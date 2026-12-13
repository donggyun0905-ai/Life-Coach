import json
import logging
import os
import uuid
from io import BytesIO
from typing import Callable, List, Type

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, conlist
from sqlalchemy.orm import Session

from ..core import config
from ..core.limits import DailyLimiter
from ..core.security import Principal, get_current_uid, require_device
from ..models.daliy_sum import daily_summary
from ..models.health import (
    CaloriesData,
    DistanceData,
    ExerciseData,
    HeartRateData,
    OxygenData,
    SleepData,
    StepData,
)
from ..models.pill import PillDose, PillResult
from ..models.pill_ai import analyze_pill_image_llm
from ..schemas.database import get_db
from ..schemas.dto import (
    CaloriesDTO,
    DistanceDTO,
    ExerciseDTO,
    HeartRateDTO,
    OxygenDTO,
    SleepDTO,
    StepDTO,
)

logger = logging.getLogger("lifecoach")

# 건강 데이터 전송은 휴대폰 앱(device_token)만, 알약은 공유 코드로도 (가족이 대신 관리).
# uid는 언제나 토큰에서 정한다.
router = APIRouter(prefix="/v1/ingest", tags=["ingest"])

pill_limiter = DailyLimiter(config.PILL_DAILY_PER_DEVICE, config.PILL_DAILY_TOTAL, "알약 분석")

MAX_BATCH = 5000  # 한 번에 받을 최대 레코드 수 (대용량 요청으로 서버를 멈추게 하는 것 방지)


def _upsert(
    db: Session,
    uid: str,
    items: List[BaseModel],
    model: Type,
    key_fields: tuple,
    date_of: Callable,
):
    """(uid + key_fields) 기준 upsert 후, 영향받은 (uid, 날짜)마다 일일 요약을 다시 계산한다."""
    if any(item.uid is not None and item.uid != uid for item in items):
        raise HTTPException(status_code=403, detail="다른 기기의 데이터는 보낼 수 없습니다.")
    affected = set()
    for item in items:
        data = {**item.model_dump(), "uid": uid}
        filters = [model.uid == uid] + [getattr(model, f) == data[f] for f in key_fields]
        existing = db.query(model).filter(*filters).first()
        if existing:
            for k, v in data.items():
                setattr(existing, k, v)
        else:
            db.add(model(**data))
        affected.add((uid, date_of(item)))
    db.flush()

    for u, d in affected:
        daily_summary(db, u, d, commit=False)
    db.commit()
    return {"ok": True, "received": len(items), "days_updated": len(affected)}


Batch = lambda dto: conlist(dto, max_length=MAX_BATCH)  # noqa: E731


# 🚶 Steps
@router.post("/steps")
def ingest_steps(data: Batch(StepDTO), p: Principal = Depends(require_device), db: Session = Depends(get_db)):
    return _upsert(db, p.uid, data, StepData, ("start_time", "end_time"), lambda i: i.start_time.date())


# ❤️ Heart Rate — 예전에는 첫 번째 항목 날짜만 요약에 반영돼 자정을 넘는 배치가 누락됐다.
@router.post("/heartrate")
def ingest_heartrates(data: Batch(HeartRateDTO), p: Principal = Depends(require_device), db: Session = Depends(get_db)):
    return _upsert(db, p.uid, data, HeartRateData, ("time",), lambda i: i.time.date())


# 📏 Distance
@router.post("/distance")
def ingest_distance(data: Batch(DistanceDTO), p: Principal = Depends(require_device), db: Session = Depends(get_db)):
    return _upsert(db, p.uid, data, DistanceData, ("start_time", "end_time"), lambda i: i.start_time.date())


# 🔥 Calories
@router.post("/calories")
def ingest_calories(data: Batch(CaloriesDTO), p: Principal = Depends(require_device), db: Session = Depends(get_db)):
    return _upsert(db, p.uid, data, CaloriesData, ("start_time", "end_time"), lambda i: i.start_time.date())


# 😴 Sleep — 수면은 “끝난 날짜” 기준
@router.post("/sleep")
def ingest_sleep(data: Batch(SleepDTO), p: Principal = Depends(require_device), db: Session = Depends(get_db)):
    return _upsert(db, p.uid, data, SleepData, ("start_time", "end_time"), lambda i: i.end_time.date())


# 🏃 Exercise
@router.post("/exercise")
def ingest_exercise(data: Batch(ExerciseDTO), p: Principal = Depends(require_device), db: Session = Depends(get_db)):
    return _upsert(db, p.uid, data, ExerciseData, ("start_time", "end_time"), lambda i: i.start_time.date())


# 🩸 Oxygen
@router.post("/oxygen")
def ingest_oxygen(data: Batch(OxygenDTO), p: Principal = Depends(require_device), db: Session = Depends(get_db)):
    return _upsert(db, p.uid, data, OxygenData, ("time",), lambda i: i.time.date())


# --------------------------------------------
# 💊 Pill Image + LLM 분석

ALLOWED_IMAGE_FORMATS = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp", "HEIF": ".heic", "MPO": ".jpg"}
Image.MAX_IMAGE_PIXELS = 40_000_000  # 압축폭탄(decompression bomb) 방지


def _pill_to_dict(p: PillResult) -> dict:
    # image_path(서버 내부 경로)는 응답에 넣지 않는다.
    return {
        "id": p.id,
        "uid": p.uid,
        "pill_name": p.pill_name,
        "appearance": p.appearance,
        "main_usage": p.main_usage,
        "warning": p.warning,
        "extra_advice": p.extra_advice,
        "created_at": p.created_at,
    }


@router.post("/pill_image")
async def ingest_pill_image(
    file: UploadFile = File(...),
    uid: str = Depends(get_current_uid),
    db: Session = Depends(get_db),
):

    # 1) 크기 제한을 지키며 읽기
    content = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(content) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="이미지가 너무 큽니다.")
    if not content:
        raise HTTPException(status_code=400, detail="빈 파일입니다.")

    # 2) Content-Type 헤더가 아니라 실제 내용으로 이미지인지 검증
    try:
        with Image.open(BytesIO(content)) as img:
            fmt = img.format
            img.verify()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError):
        raise HTTPException(status_code=400, detail="이미지 파일만 업로드 가능합니다.")
    if fmt not in ALLOWED_IMAGE_FORMATS:
        raise HTTPException(status_code=400, detail="지원하지 않는 이미지 형식입니다.")

    # 3) 외부 유료 API(Gemini)를 부르므로 하루 한도를 건다 (검증을 통과한 요청만 센다)
    pill_limiter.hit(uid)

    # 4) 파일명은 서버가 정한다 (사용자 입력 파일명/uid를 경로에 쓰지 않음)
    os.makedirs(config.PILL_UPLOAD_DIR, exist_ok=True)
    save_path = os.path.join(config.PILL_UPLOAD_DIR, f"{uuid.uuid4().hex}{ALLOWED_IMAGE_FORMATS[fmt]}")
    with open(save_path, "wb") as f:
        f.write(content)

    # 5) LLM 호출 (블로킹 네트워크 호출이므로 이벤트 루프를 막지 않게 스레드풀에서)
    try:
        llm_result = await run_in_threadpool(analyze_pill_image_llm, save_path)
    except Exception:
        logger.exception("pill analysis failed")
        llm_result = {"error": "analysis_failed"}

    if not isinstance(llm_result, dict) or "error" in llm_result:
        try:
            os.remove(save_path)
        except OSError:
            pass
        err = llm_result.get("error") if isinstance(llm_result, dict) else "invalid_response"
        return {"ok": False, "uid": uid, "llm_error": err}

    def _s(key, limit=2000):
        v = llm_result.get(key)
        return str(v)[:limit] if v is not None else None

    pill = PillResult(
        uid=uid,
        image_path=save_path,
        pill_name=_s("pill_name", 255),
        appearance=_s("appearance"),
        main_usage=_s("main_usage"),
        warning=_s("warning"),
        extra_advice=_s("extra_advice"),
        info_json=json.dumps(llm_result, ensure_ascii=False)[:10000],
    )
    db.add(pill)
    db.commit()
    db.refresh(pill)

    return {"ok": True, **_pill_to_dict(pill)}


# 💊 Pill results 조회 API
@router.get("/pill_list")
def get_pill_list(uid: str = Depends(get_current_uid), db: Session = Depends(get_db)):
    results = (
        db.query(PillResult)
        .filter(PillResult.uid == uid)
        .order_by(PillResult.created_at.desc(), PillResult.id.desc())
        .all()
    )
    return [_pill_to_dict(r) for r in results]


# 💊 Pill Result 삭제 API — 본인(uid) 기록만 삭제 가능
@router.delete("/pill/{pill_id}")
def delete_pill_result(pill_id: int, uid: str = Depends(get_current_uid), db: Session = Depends(get_db)):
    record = db.query(PillResult).filter(PillResult.id == pill_id, PillResult.uid == uid).first()
    if not record:
        raise HTTPException(status_code=404, detail="삭제할 데이터가 없습니다.")

    image_path = record.image_path
    db.query(PillDose).filter(PillDose.pill_id == pill_id).delete()  # SQLite는 FK CASCADE가 기본 꺼져 있음
    db.delete(record)
    db.commit()

    # 업로드 폴더 안의 파일만 지운다
    upload_root = os.path.realpath(config.PILL_UPLOAD_DIR)
    if image_path and os.path.realpath(image_path).startswith(upload_root + os.sep):
        try:
            os.remove(image_path)
        except OSError:
            pass

    return {"ok": True, "deleted_id": pill_id}
