# app/routers/view.py
#
# 🔒 전체 사용자 원시 데이터 덤프 — 디버깅용 관리자 API.
# 예전엔 인증 없이 열려 있어 모든 사람의 건강 데이터가 그대로 노출됐다.
# 이제 X-ADMIN-TOKEN 헤더(= ADMIN_TOKEN 환경변수)가 있어야만 동작하고,
# ADMIN_TOKEN 이 설정돼 있지 않으면 항상 403 이다.

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..core.security import require_admin
from ..models import health
from ..schemas.database import get_db

router = APIRouter(prefix="/v1/view", tags=["admin"], dependencies=[Depends(require_admin)])

_MODELS = {
    "steps": health.StepData,
    "heartrates": health.HeartRateData,
    "distances": health.DistanceData,
    "calories": health.CaloriesData,
    "sleeps": health.SleepData,
    "exercises": health.ExerciseData,
    "oxygens": health.OxygenData,
}


def _make(model):
    def handler(limit: int = Query(500, ge=1, le=5000), db: Session = Depends(get_db)):
        return db.query(model).order_by(model.id.desc()).limit(limit).all()

    return handler


for _name, _model in _MODELS.items():
    router.add_api_route(f"/{_name}", _make(_model), methods=["GET"], name=f"view_{_name}")
