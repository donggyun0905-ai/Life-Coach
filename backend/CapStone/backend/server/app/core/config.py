# app/core/config.py
#
# 서버 설정을 환경변수(.env)에서 한 곳으로 읽는다.
# 비밀값(토큰, 키)은 절대 코드에 하드코딩하지 말고 .env / Render 환경변수로만 넣는다.

import logging
import os
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("lifecoach")

_DEV_API_TOKEN = "local-dev-token"

# 앱/안드로이드가 Authorization: Bearer <API_TOKEN> 으로 보내는 공용 토큰.
API_TOKEN = os.getenv("API_TOKEN") or _DEV_API_TOKEN
if API_TOKEN == _DEV_API_TOKEN:
    logger.warning("API_TOKEN 환경변수가 없어 개발용 기본 토큰을 사용합니다. 배포 환경에서는 반드시 설정하세요.")

# 전체 uid 목록 / 전체 데이터 덤프 같은 관리자 전용 API용 토큰. 비어 있으면 해당 API는 비활성화.
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")

# 허용할 프론트엔드 Origin 목록 (쉼표 구분). 예: https://my-front.vercel.app,http://localhost:3000
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]

# /docs, /openapi.json 노출 여부 (배포 시 false 권장)
ENABLE_DOCS = os.getenv("ENABLE_DOCS", "true").lower() == "true"

# 알약 사진 저장 위치 / 최대 크기
PILL_UPLOAD_DIR = os.getenv("PILL_UPLOAD_DIR", "pill_uploads")
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_MB", "8")) * 1024 * 1024

# Gemini Vision 모델 이름 (모델이 바뀌어도 코드 수정 없이 교체)
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.6-flash")

# 하루 경계를 나눌 기준 시간대. 한국은 서머타임이 없으므로 고정 오프셋(+9)으로 충분하다.
APP_TZ = timezone(timedelta(hours=float(os.getenv("APP_UTC_OFFSET_HOURS", "9"))))


def to_local_naive(dt: datetime) -> datetime:
    """타임존이 붙은 시각을 APP_TZ 기준 로컬 시각(naive)으로 바꾼다.
    안드로이드는 UTC('...Z')로 보내는데, DB 컬럼은 타임존이 없으므로
    그대로 저장하면 한국 시간 0~9시 데이터가 전날로 집계된다."""
    if dt.tzinfo is None:
        return dt
    return dt.astimezone(APP_TZ).replace(tzinfo=None)


def now_local() -> datetime:
    return datetime.now(APP_TZ).replace(tzinfo=None)


def today_local():
    return now_local().date()
