# app/main.py

import logging
import os

import uvicorn
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .core import config
from .models import device as _device_models  # noqa: F401  (테이블 등록용)
from .models import fcm as _fcm_models  # noqa: F401
from .models import health
from .models import pill as _pill_models  # noqa: F401
from .routers import Ai_api, data, devices, fcm, ingest, meds, view
from .schemas.database import engine

logging.basicConfig(level=logging.INFO)

app = FastAPI(
    title="Life Coach API",
    docs_url="/docs" if config.ENABLE_DOCS else None,
    redoc_url=None,
    openapi_url="/openapi.json" if config.ENABLE_DOCS else None,
)

# CORS — 허용 Origin은 ALLOWED_ORIGINS 환경변수로 지정.
# (예전 설정 allow_origins=["*"] + allow_credentials=True 는 모든 사이트를 허용하는 조합이었다.)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Cache-Control", "no-store")  # 건강 데이터는 캐시하지 않는다
    return response


# 라우터 등록
app.include_router(devices.router)
app.include_router(ingest.router)
app.include_router(view.router)
app.include_router(data.router)
app.include_router(fcm.router)
app.include_router(Ai_api.router)
app.include_router(meds.router)

# DB 테이블 생성 (없는 테이블만 만든다)
health.Base.metadata.create_all(bind=engine)


@app.get("/")
def root():
    return {"msg": "Health API Server running!"}


@app.get("/health")
def healthcheck():
    return {"ok": True}


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("app.main:app", host="0.0.0.0", port=port, reload=os.environ.get("RELOAD") == "1")
