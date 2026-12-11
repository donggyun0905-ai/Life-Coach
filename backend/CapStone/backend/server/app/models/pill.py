# server/app/models/pill.py

from sqlalchemy import Column, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func

from ..schemas.database import Base


class PillResult(Base):
    __tablename__ = "pill_results"

    id = Column(Integer, primary_key=True, index=True)
    uid = Column(String, index=True, nullable=False)

    # 업로드된 이미지 경로 (서버 내부 경로 — 클라이언트에는 노출하지 않는다)
    image_path = Column(String, nullable=False)

    # LLM이 뽑아준 정보들
    pill_name = Column(String, nullable=True)        # 알약 이름 추정
    appearance = Column(Text, nullable=True)         # 모양/색/각인 요약
    main_usage = Column(Text, nullable=True)         # 주 사용 용도
    warning = Column(Text, nullable=True)            # 주의사항/경고
    extra_advice = Column(Text, nullable=True)       # 추가 조언

    # 원본 LLM JSON 전체를 문자열로 저장
    info_json = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())


class PillDose(Base):
    """복약 체크 기록 (아침/점심/저녁). 예전에는 화면 상태로만 있어 새로고침하면 사라졌다."""

    __tablename__ = "pill_doses"

    id = Column(Integer, primary_key=True, index=True)
    uid = Column(String(255), nullable=False, index=True)
    pill_id = Column(Integer, ForeignKey("pill_results.id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    slot = Column(String(10), nullable=False)  # morning / noon / night
    taken_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("pill_id", "date", "slot", name="_pill_date_slot_uc"),)
