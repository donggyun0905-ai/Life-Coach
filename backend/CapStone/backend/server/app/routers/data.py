from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..core.config import now_local, today_local
from ..core.security import get_current_uid, require_admin
from ..models.health import (
    CaloriesData,
    DailySummary,
    DistanceData,
    ExerciseData,
    HeartRateData,
    OxygenData,
    SleepData,
    StepData,
)
from ..schemas.database import get_db

# 인증은 get_current_uid(기기 토큰·공유 코드)가 한다. /uids 는 관리자 전용.
router = APIRouter(prefix="/v1/data", tags=["data"])

MAX_RANGE_DAYS = 400  # 기간 조회 최대 범위


def _check_range(start, end):
    if end < start:
        raise HTTPException(status_code=400, detail="end_date는 start_date 이후여야 합니다.")
    if (end - start) > timedelta(days=MAX_RANGE_DAYS):
        raise HTTPException(status_code=400, detail=f"조회 기간은 최대 {MAX_RANGE_DAYS}일입니다.")


def _summary_dict(r: DailySummary) -> dict:
    return {
        "date": r.date,
        "steps": r.steps,
        "distance_m": r.distance_m,
        "calories_kcal": r.calories_kcal,
        "avg_heart_rate": r.avg_heart_rate,
        "min_heart_rate": r.min_heart_rate,
        "max_heart_rate": r.max_heart_rate,
        "sleep_minutes": r.sleep_minutes,
        "exercise_count": r.exercise_count,
        "avg_oxygen": r.avg_oxygen,
    }


# ------------------------------
# 🔒 UID 리스트 조회 (관리자 전용)
#   예전엔 인증 없이 공개돼 있어서, 모든 uid를 알아낸 뒤 누구의 건강 데이터든 볼 수 있었다.
#   (지금은 uid만 알아서는 아무것도 볼 수 없다.)
# ------------------------------
@router.get("/uids", dependencies=[Depends(require_admin)])
def get_uids(db: Session = Depends(get_db)):
    uids = db.query(DailySummary.uid).distinct().all()
    return [u[0] for u in uids]


TYPE_MAP = {
    "steps": StepData,
    "heart_rate": HeartRateData,
    "distance": DistanceData,
    "calories": CaloriesData,
    "sleep": SleepData,
    "exercise": ExerciseData,
    "oxygen": OxygenData,
}


def _row_dict(row) -> dict:
    return {c.name: getattr(row, c.name) for c in row.__table__.columns}


# ------------------------------
# ✅ 나의 원시 데이터 조회 (/me)
# ------------------------------
@router.get("/me")
def get_my_data(
    data_type: str = Query(..., alias="type", description=", ".join(TYPE_MAP)),
    start_date: datetime = Query(..., description="조회 시작 (YYYY-MM-DDTHH:MM:SS)"),
    end_date: datetime = Query(..., description="조회 종료 (YYYY-MM-DDTHH:MM:SS)"),
    uid: str = Depends(get_current_uid),
    db: Session = Depends(get_db),
):
    model = TYPE_MAP.get(data_type)
    if not model:
        raise HTTPException(status_code=400, detail=f"Invalid type: {data_type}")
    _check_range(start_date, end_date)

    q = db.query(model).filter(model.uid == uid)
    if hasattr(model, "start_time"):
        q = q.filter(model.start_time >= start_date, model.end_time <= end_date).order_by(model.start_time)
    else:
        q = q.filter(model.time >= start_date, model.time <= end_date).order_by(model.time)

    data = [_row_dict(r) for r in q.limit(20000).all()]
    return {
        "uid": uid,
        "type": data_type,
        "start_date": start_date.strftime("%Y-%m-%d %H:%M:%S"),
        "end_date": end_date.strftime("%Y-%m-%d %H:%M:%S"),
        "record_count": len(data),
        "data": data,
    }


# ================================
# ⭐ 나의 Summary 조회 (/me-summary)
# ================================
@router.get("/me-summary")
def get_my_summary(
    start_date: date = Query(...),
    end_date: date = Query(...),
    uid: str = Depends(get_current_uid),
    db: Session = Depends(get_db),
):
    _check_range(start_date, end_date)
    rows = (
        db.query(DailySummary)
        .filter(DailySummary.uid == uid, DailySummary.date >= start_date, DailySummary.date <= end_date)
        .order_by(DailySummary.date.asc())
        .all()
    )
    summary_data = [_summary_dict(r) for r in rows]
    return {
        "uid": uid,
        "start_date": start_date,
        "end_date": end_date,
        "days": len(summary_data),
        "summary": summary_data,
    }


# ================================
# ⭐ 오늘 Summary 조회 (/today-summary)
# ================================
@router.get("/today-summary")
def get_today_summary(uid: str = Depends(get_current_uid), db: Session = Depends(get_db)):
    today = today_local()
    r = db.query(DailySummary).filter(DailySummary.uid == uid, DailySummary.date == today).first()
    if not r:
        return {"uid": uid, "date": today, "has_summary": False, "message": "No summary for today"}
    return {"uid": uid, "has_summary": True, **_summary_dict(r)}


# ================================
# 🚨 건강 알림 (/alerts)
#   보호자 화면용. 최근 심박·산소포화도·데이터 수신 여부를 규칙으로 판정한다.
#   ※ 의료 진단이 아니라 참고용 알림이다.
# ================================
HR_NORMAL = (55, 100)
HR_WARN = (45, 130)
SPO2_WARN = 95
SPO2_DANGER = 90
STALE_HOURS = 12

_LEVEL_ORDER = {"normal": 0, "unknown": 1, "warn": 2, "danger": 3}


def evaluate_alerts(latest_hr, latest_spo2, last_seen, now, today_steps=None, avg_steps=None):
    alerts = []

    if latest_hr is not None:
        bpm = latest_hr.bpm
        if HR_NORMAL[0] <= bpm <= HR_NORMAL[1]:
            pass
        elif HR_WARN[0] <= bpm <= HR_WARN[1]:
            alerts.append({"type": "heart_rate", "level": "warn", "message": f"심박수가 평소 범위를 벗어났어요 ({bpm:.0f}bpm)."})
        else:
            alerts.append({"type": "heart_rate", "level": "danger", "message": f"심박수가 매우 높거나 낮아요 ({bpm:.0f}bpm). 상태를 확인해주세요."})

    if latest_spo2 is not None:
        pct = latest_spo2.percentage
        if pct < SPO2_DANGER:
            alerts.append({"type": "oxygen", "level": "danger", "message": f"산소포화도가 낮아요 ({pct:.0f}%). 상태를 확인해주세요."})
        elif pct < SPO2_WARN:
            alerts.append({"type": "oxygen", "level": "warn", "message": f"산소포화도가 조금 낮아요 ({pct:.0f}%)."})

    if last_seen is None:
        alerts.append({"type": "no_data", "level": "unknown", "message": "아직 수신된 데이터가 없어요."})
    elif now - last_seen > timedelta(hours=STALE_HOURS):
        hours = int((now - last_seen).total_seconds() // 3600)
        alerts.append({"type": "no_data", "level": "warn", "message": f"{hours}시간 동안 새 데이터가 없어요. 안부를 확인해보세요."})

    if today_steps is not None and avg_steps and now.hour >= 18 and today_steps < avg_steps * 0.3:
        alerts.append({"type": "low_activity", "level": "warn", "message": "오늘 활동량이 평소보다 많이 적어요."})

    level = max((a["level"] for a in alerts), key=_LEVEL_ORDER.get, default="normal")
    if level == "unknown" and latest_hr is not None:
        level = "normal"
    return level, alerts


@router.get("/alerts")
def get_alerts(uid: str = Depends(get_current_uid), db: Session = Depends(get_db)):
    now = now_local()
    latest_hr = (
        db.query(HeartRateData)
        .filter(HeartRateData.uid == uid, HeartRateData.time >= now - timedelta(hours=STALE_HOURS))
        .order_by(HeartRateData.time.desc())
        .first()
    )
    latest_spo2 = (
        db.query(OxygenData)
        .filter(OxygenData.uid == uid, OxygenData.time >= now - timedelta(hours=24))
        .order_by(OxygenData.time.desc())
        .first()
    )

    candidates = [latest_hr.time if latest_hr else None]
    last_step = db.query(StepData.end_time).filter(StepData.uid == uid).order_by(StepData.end_time.desc()).first()
    candidates.append(last_step[0] if last_step else None)
    any_hr = db.query(HeartRateData.time).filter(HeartRateData.uid == uid).order_by(HeartRateData.time.desc()).first()
    candidates.append(any_hr[0] if any_hr else None)
    last_seen = max((c for c in candidates if c is not None), default=None)

    today = now.date()
    rows = (
        db.query(DailySummary)
        .filter(DailySummary.uid == uid, DailySummary.date >= today - timedelta(days=14), DailySummary.date <= today)
        .all()
    )
    today_row = next((r for r in rows if r.date == today), None)
    past = [r.steps for r in rows if r.date != today and r.steps]
    avg_steps = sum(past) / len(past) if past else None

    level, alerts = evaluate_alerts(
        latest_hr, latest_spo2, last_seen, now,
        today_steps=today_row.steps if today_row else None, avg_steps=avg_steps,
    )
    return {
        "uid": uid,
        "level": level,
        "latest_heart_rate": {"bpm": latest_hr.bpm, "time": latest_hr.time} if latest_hr else None,
        "latest_oxygen": {"percentage": latest_spo2.percentage, "time": latest_spo2.time} if latest_spo2 else None,
        "last_seen": last_seen,
        "alerts": alerts,
    }
