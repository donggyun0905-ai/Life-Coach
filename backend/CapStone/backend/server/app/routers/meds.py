# app/routers/meds.py — 복약 체크(아침/점심/저녁) 저장

from datetime import date as date_type
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.config import today_local
from ..core.security import require_api_token, uid_query
from ..models.pill import PillDose, PillResult
from ..schemas.database import get_db

router = APIRouter(prefix="/v1/meds", tags=["meds"], dependencies=[Depends(require_api_token)])

Slot = Literal["morning", "noon", "night"]


@router.get("/doses")
def get_doses(
    uid: str = Depends(uid_query),
    date: Optional[date_type] = Query(None, description="기본값: 오늘"),
    db: Session = Depends(get_db),
):
    d = date or today_local()
    rows = db.query(PillDose).filter(PillDose.uid == uid, PillDose.date == d).all()
    doses = {}
    for r in rows:
        doses.setdefault(r.pill_id, {"morning": False, "noon": False, "night": False})[r.slot] = True
    return {"uid": uid, "date": d, "doses": doses}


class DoseUpdate(BaseModel):
    pill_id: int
    slot: Slot
    taken: bool
    date: Optional[date_type] = None


@router.put("/doses")
def set_dose(body: DoseUpdate, uid: str = Depends(uid_query), db: Session = Depends(get_db)):
    pill = db.query(PillResult).filter(PillResult.id == body.pill_id, PillResult.uid == uid).first()
    if not pill:
        raise HTTPException(status_code=404, detail="해당 약을 찾을 수 없습니다.")

    d = body.date or today_local()
    existing = (
        db.query(PillDose)
        .filter(PillDose.pill_id == body.pill_id, PillDose.date == d, PillDose.slot == body.slot)
        .first()
    )
    if body.taken and not existing:
        db.add(PillDose(uid=uid, pill_id=body.pill_id, date=d, slot=body.slot))
    elif not body.taken and existing:
        db.delete(existing)
    db.commit()
    return {"ok": True, "pill_id": body.pill_id, "date": d, "slot": body.slot, "taken": body.taken}
