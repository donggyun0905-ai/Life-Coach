from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.config import today_local
from ..core.security import get_current_uid, require_api_token
from ..models.health import DailySummary
from ..models.open_Ai import run_open_ai_full_report
from ..schemas.database import get_db

router = APIRouter(prefix="/v1/ai", tags=["AI"], dependencies=[Depends(require_api_token)])


def _to_dict(r: DailySummary) -> dict:
    return {
        "date": r.date.isoformat(),
        "steps": r.steps,
        "distance_m": r.distance_m,
        "calories_kcal": r.calories_kcal,
        "avg_heart_rate": r.avg_heart_rate,
        "sleep_minutes": r.sleep_minutes,
        "avg_oxygen": r.avg_oxygen,
    }


@router.get("/report")
def full_ai_report(uid: str = Depends(get_current_uid), db: Session = Depends(get_db)):
    today = today_local()

    # 30일치를 한 번에 읽고 15일치는 그 안에서 잘라 쓴다 (쿼리 1회)
    rows30 = (
        db.query(DailySummary)
        .filter(DailySummary.uid == uid, DailySummary.date >= today - timedelta(days=30), DailySummary.date <= today)
        .order_by(DailySummary.date.asc())
        .all()
    )
    health30 = [_to_dict(r) for r in rows30]
    cutoff15 = (today - timedelta(days=15)).isoformat()
    health15 = [h for h in health30 if h["date"] >= cutoff15]

    if len(health15) < 5:
        return {"error": "데이터 부족", "message": "15일 예측을 위해 5일 이상 필요", "days_loaded": len(health15)}
    if len(health30) < 10:
        return {"error": "데이터 부족", "message": "습관 추천을 위해 10일 이상 필요", "days_loaded": len(health30)}

    result = run_open_ai_full_report(health15, health30)
    return {"uid": uid, "prediction": result.get("prediction"), "habit": result.get("habit")}
