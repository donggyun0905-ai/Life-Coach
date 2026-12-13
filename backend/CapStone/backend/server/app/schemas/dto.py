from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from ..core.config import to_local_naive
from ..core.security import is_valid_uid


# ✅ 공통 베이스: 시각을 APP_TZ 로컬 시각으로 정규화
#   uid는 서버가 토큰에서 정한다. 예전 앱 호환을 위해 받기는 하지만,
#   토큰의 uid와 다르면 ingest 라우터가 403으로 거절한다.
class BaseHealth(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uid: Optional[str] = None

    @field_validator("uid")
    @classmethod
    def _check_uid(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not is_valid_uid(v):
            raise ValueError("invalid uid")
        return v

    @field_validator("start_time", "end_time", "time", mode="after", check_fields=False)
    @classmethod
    def _normalize_tz(cls, v: datetime) -> datetime:
        return to_local_naive(v)


class _Interval(BaseHealth):
    start_time: datetime
    end_time: datetime

    @model_validator(mode="after")
    def _check_order(self):
        if self.end_time < self.start_time:
            raise ValueError("end_time must be >= start_time")
        return self


# 🚶 Steps
class StepDTO(_Interval):
    count: int = Field(ge=0, le=200_000)


# ❤️ Heart Rate
class HeartRateDTO(BaseHealth):
    bpm: float = Field(gt=0, le=300)
    time: datetime


# 📏 Distance
class DistanceDTO(_Interval):
    distance: float = Field(ge=0, le=500_000)


# 🔥 Calories
class CaloriesDTO(_Interval):
    calories_kcal: float = Field(ge=0, le=50_000)


# 😴 Sleep
class SleepDTO(_Interval):
    title: str = Field(default="Sleep Session", max_length=50)


# 🏃 Exercise
class ExerciseDTO(_Interval):
    exercise_type: str = Field(max_length=100)


# 🩸 Oxygen
class OxygenDTO(BaseHealth):
    percentage: float = Field(ge=0, le=100)
    time: datetime
