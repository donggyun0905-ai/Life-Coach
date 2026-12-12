# app/models/device.py
#
# 기기 등록 정보. 토큰 원문은 저장하지 않고 SHA-256 해시만 저장한다.
#  - device_token: 휴대폰 앱만 가진다. 건강 데이터 전송(ingest)·FCM 등록·공유 코드 재발급.
#  - share_code  : 화면에 보여 주고 가족에게 건네는 코드. 조회·복약 관리용 (데이터 전송은 못 함).

from sqlalchemy import Column, DateTime, String, func

from ..schemas.database import Base


class Device(Base):
    __tablename__ = "devices"

    uid = Column(String(64), primary_key=True)
    device_token_hash = Column(String(64), nullable=False, unique=True, index=True)
    share_code_hash = Column(String(64), nullable=False, unique=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    share_code_rotated_at = Column(DateTime(timezone=True), server_default=func.now())
