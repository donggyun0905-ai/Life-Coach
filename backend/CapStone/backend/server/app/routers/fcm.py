# app/routers/fcm.py
import json
import logging
import os

import requests
from fastapi import APIRouter, Depends, HTTPException
from google.auth.transport.requests import Request
from google.oauth2 import service_account
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from ..core.security import is_valid_uid, require_api_token
from ..models.fcm import FcmToken
from ..schemas.database import get_db

logger = logging.getLogger("lifecoach")

# 예전엔 인증이 없어 누구나 남의 uid에 자기 FCM 토큰을 덮어쓰거나 푸시를 마구 보낼 수 있었다.
router = APIRouter(prefix="/v1/fcm", tags=["fcm"], dependencies=[Depends(require_api_token)])


class _UidModel(BaseModel):
    uid: str

    @field_validator("uid")
    @classmethod
    def _check_uid(cls, v):
        if not is_valid_uid(v):
            raise ValueError("invalid uid")
        return v


# ================================
# 1️⃣ FCM 토큰 등록
# ================================
class FcmRegisterRequest(_UidModel):
    token: str = Field(min_length=10, max_length=512)


@router.post("/register")
def register_fcm_token(req: FcmRegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(FcmToken).filter(FcmToken.uid == req.uid).first()
    if existing:
        existing.token = req.token
    else:
        db.add(FcmToken(uid=req.uid, token=req.token))
    db.commit()
    return {"ok": True}


# ================================
# 2️⃣ Silent Push 발송 (HTTP v1 방식)
# ================================
class PushRequest(_UidModel):
    pass


_credentials = None


def _get_credentials():
    """서비스 계정 자격증명을 한 번만 로드하고, 만료됐을 때만 갱신한다."""
    global _credentials
    if _credentials is None:
        creds_json = os.getenv("GOOGLE_APPLICATION_CREDENTIALS_JSON")
        if not creds_json:
            raise HTTPException(status_code=503, detail="Push is not configured")
        info = json.loads(creds_json)
        _credentials = service_account.Credentials.from_service_account_info(
            info, scopes=["https://www.googleapis.com/auth/firebase.messaging"]
        )
    if not _credentials.valid:
        _credentials.refresh(Request())
    return _credentials


@router.post("/push")
def push_silent(req: PushRequest, db: Session = Depends(get_db)):
    token_row = db.query(FcmToken).filter(FcmToken.uid == req.uid).first()
    if not token_row or not token_row.token:
        raise HTTPException(status_code=404, detail="FCM token not found for uid")

    credentials = _get_credentials()
    url = f"https://fcm.googleapis.com/v1/projects/{credentials.project_id}/messages:send"
    payload = {"message": {"token": token_row.token, "data": {"type": "sync_trigger"}}}
    headers = {"Authorization": f"Bearer {credentials.token}", "Content-Type": "application/json"}

    try:
        res = requests.post(url, headers=headers, json=payload, timeout=10)
    except requests.RequestException:
        logger.exception("FCM request failed")
        raise HTTPException(status_code=502, detail="FCM request failed")
    if res.status_code != 200:
        # 상세 응답은 서버 로그에만 남긴다
        logger.error("FCM v1 error %s: %s", res.status_code, res.text[:500])
        raise HTTPException(status_code=502, detail="FCM send failed")

    return {"ok": True}
