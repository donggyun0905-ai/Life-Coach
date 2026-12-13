# app/routers/devices.py — 기기 등록 / 공유 코드

import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..core import config
from ..core.limits import DailyLimiter
from ..core.security import (
    Principal,
    get_principal,
    hash_token,
    new_device_token,
    new_share_code,
    require_device,
)
from ..models.device import Device
from ..schemas.database import get_db

router = APIRouter(prefix="/v1/devices", tags=["devices"])

register_limiter = DailyLimiter(config.REGISTER_DAILY_PER_IP, config.REGISTER_DAILY_TOTAL, "기기 등록")


@router.post("/register", status_code=201)
def register_device(request: Request, db: Session = Depends(get_db)):
    """휴대폰 앱이 처음 실행될 때 한 번 부른다. 토큰 원문은 이 응답에서만 한 번 보인다."""
    register_limiter.hit(request.client.host if request.client else "unknown")
    device_token, share_code = new_device_token(), new_share_code()
    dev = Device(
        uid="lc-" + str(uuid.uuid4()),
        device_token_hash=hash_token(device_token),
        share_code_hash=hash_token(share_code),
    )
    db.add(dev)
    db.commit()
    return {"uid": dev.uid, "device_token": device_token, "share_code": share_code}


@router.post("/share-code")
def rotate_share_code(p: Principal = Depends(require_device), db: Session = Depends(get_db)):
    """공유 코드를 새로 만든다. 예전 코드로 보던 사람은 더 이상 볼 수 없다."""
    share_code = new_share_code()
    dev = db.get(Device, p.uid)
    dev.share_code_hash = hash_token(share_code)
    dev.share_code_rotated_at = func.now()
    db.commit()
    return {"uid": p.uid, "share_code": share_code}


@router.get("/me")
def whoami(p: Principal = Depends(get_principal)):
    """코드가 맞는지 확인용 (웹의 코드 입력 화면)."""
    return {"uid": p.uid, "scope": p.scope}
