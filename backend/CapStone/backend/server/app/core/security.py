# app/core/security.py
#
# 인증 방식 (기기별 토큰)
#   예전엔 모든 앱이 같은 API_TOKEN 하나를 쓰고, "누구의 데이터인지(uid)"는 요청이
#   헤더·쿼리에 직접 적어 보냈다. 토큰은 웹 번들에 그대로 들어가므로 사실상 공개였고,
#   남의 uid만 알면 그 사람의 건강 데이터를 읽고 쓸 수 있었다.
#
#   이제는 휴대폰 앱이 처음 실행될 때 POST /v1/devices/register 로 기기를 등록하고
#   두 가지 토큰을 받는다.
#     - device_token (lcd_…): 앱만 보관. 건강 데이터 전송, FCM 등록, 공유 코드 재발급.
#     - share_code   (lcs_…): 화면에 보여 주는 코드. 본인·가족이 웹에서 조회·복약 관리.
#   요청은 Authorization: Bearer <토큰> 하나만 보내고, uid는 서버가 토큰에서 찾는다.
#   요청 본문·쿼리의 uid는 믿지 않는다.

import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass

from fastapi import Depends, Header, HTTPException, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from . import config
from ..models.device import Device
from ..schemas.database import get_db

# uid 형식 (서버가 만드는 값은 lc-<uuid4>). 파일명·로그에 쓰일 수 있으니 형식을 강제한다.
UID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{3,64}$")

DEVICE_PREFIX = "lcd_"
SHARE_PREFIX = "lcs_"

SCOPE_DEVICE = "device"  # 휴대폰 앱 (모든 권한)
SCOPE_SHARE = "share"    # 공유 코드 (조회 + 복약 관리)

_bearer = HTTPBearer(auto_error=False)


def is_valid_uid(uid: str) -> bool:
    return bool(uid) and bool(UID_PATTERN.fullmatch(uid))


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_device_token() -> str:
    return DEVICE_PREFIX + secrets.token_urlsafe(32)


def new_share_code() -> str:
    return SHARE_PREFIX + secrets.token_urlsafe(24)  # 접두어 뒤 32자


def _token_matches(given: str, expected: str) -> bool:
    return bool(expected) and hmac.compare_digest(given.encode(), expected.encode())


@dataclass(frozen=True)
class Principal:
    uid: str
    scope: str


def _unauthorized() -> HTTPException:
    return HTTPException(status_code=401, detail="Unauthorized", headers={"WWW-Authenticate": "Bearer"})


def get_principal(
    credentials: HTTPAuthorizationCredentials = Security(_bearer),
    db: Session = Depends(get_db),
) -> Principal:
    """Authorization: Bearer <device_token | share_code> → 누구인지."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()
    token = credentials.credentials
    if len(token) > 128:
        raise _unauthorized()
    h = hash_token(token)
    dev, scope = None, None
    if token.startswith(DEVICE_PREFIX):
        dev, scope = db.query(Device).filter(Device.device_token_hash == h).first(), SCOPE_DEVICE
    elif token.startswith(SHARE_PREFIX):
        dev, scope = db.query(Device).filter(Device.share_code_hash == h).first(), SCOPE_SHARE
    if dev is None:
        raise _unauthorized()
    return Principal(uid=dev.uid, scope=scope)


def require_device(p: Principal = Depends(get_principal)) -> Principal:
    """휴대폰 앱(device_token)만 허용."""
    if p.scope != SCOPE_DEVICE:
        raise HTTPException(status_code=403, detail="이 작업은 휴대폰 앱에서만 할 수 있어요.")
    return p


def get_current_uid(p: Principal = Depends(get_principal)) -> str:
    return p.uid


def require_admin(x_admin_token: str = Header("", alias="X-ADMIN-TOKEN")) -> None:
    """관리자 전용 API. ADMIN_TOKEN 이 설정돼 있지 않으면 아예 막는다."""
    if not config.ADMIN_TOKEN or not _token_matches(x_admin_token, config.ADMIN_TOKEN):
        raise HTTPException(status_code=403, detail="Forbidden")
