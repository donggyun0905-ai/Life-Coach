# app/core/security.py

import hmac
import re

from fastapi import Header, HTTPException, Query, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from . import config

# uid는 파일명·헤더·쿼리에 그대로 쓰이므로 형식을 강제한다 (경로 조작 방지).
UID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{3,64}$")

_bearer = HTTPBearer(auto_error=False)


def is_valid_uid(uid: str) -> bool:
    return bool(uid) and bool(UID_PATTERN.fullmatch(uid))


def validate_uid(uid: str) -> str:
    if not is_valid_uid(uid):
        raise HTTPException(status_code=400, detail="uid 형식이 올바르지 않습니다. (영문/숫자/-/_ 3~64자)")
    return uid


def _token_matches(given: str, expected: str) -> bool:
    return bool(expected) and hmac.compare_digest(given.encode(), expected.encode())


def require_api_token(credentials: HTTPAuthorizationCredentials = Security(_bearer)) -> None:
    """Authorization: Bearer <API_TOKEN> 검사."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not _token_matches(
        credentials.credentials, config.API_TOKEN
    ):
        raise HTTPException(status_code=401, detail="Unauthorized")


def require_admin(x_admin_token: str = Header("", alias="X-ADMIN-TOKEN")) -> None:
    """관리자 전용 API. ADMIN_TOKEN 이 설정돼 있지 않으면 아예 막는다."""
    if not config.ADMIN_TOKEN or not _token_matches(x_admin_token, config.ADMIN_TOKEN):
        raise HTTPException(status_code=403, detail="Forbidden")


def get_current_uid(x_device_token: str = Header(..., alias="X-DEVICE-TOKEN")) -> str:
    """X-DEVICE-TOKEN 헤더의 uid. 형식만 검증한다 (DB에 아무것도 쓰지 않음)."""
    return validate_uid(x_device_token)


def uid_query(uid: str = Query(...)) -> str:
    return validate_uid(uid)
