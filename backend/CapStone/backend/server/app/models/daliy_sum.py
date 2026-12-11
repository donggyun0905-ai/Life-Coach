from datetime import date, datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models.health import (
    CaloriesData,
    DailySummary,
    DistanceData,
    ExerciseData,
    HeartRateData,
    OxygenData,
    SleepData,
    StepData,
)


def _duration_seconds(rows) -> float:
    # DB 함수(extract epoch)는 SQLite에서 동작하지 않아 파이썬에서 계산한다.
    return sum(max((r.end_time - r.start_time).total_seconds(), 0) for r in rows)


def daily_summary(db: Session, uid: str, target_date: date, commit: bool = True):
    start_dt = datetime.combine(target_date, datetime.min.time())
    end_dt = start_dt + timedelta(days=1)

    # 🚶 총 걸음 수 — 시작 시각 기준으로 하루에 귀속 (자정을 걸친 구간도 누락되지 않게)
    total_steps = db.query(func.sum(StepData.count)).filter(
        StepData.uid == uid, StepData.start_time >= start_dt, StepData.start_time < end_dt
    ).scalar() or 0

    # ❤️ 평균 / 최소 / 최대 심박수 (한 번의 쿼리로)
    avg_hr, min_hr, max_hr = db.query(
        func.avg(HeartRateData.bpm), func.min(HeartRateData.bpm), func.max(HeartRateData.bpm)
    ).filter(HeartRateData.uid == uid, HeartRateData.time >= start_dt, HeartRateData.time < end_dt).one()

    # 📏 총 거리(m)
    total_distance = db.query(func.sum(DistanceData.distance)).filter(
        DistanceData.uid == uid, DistanceData.start_time >= start_dt, DistanceData.start_time < end_dt
    ).scalar() or 0

    # 🔥 총 칼로리(kcal)
    total_calories = db.query(func.sum(CaloriesData.calories_kcal)).filter(
        CaloriesData.uid == uid, CaloriesData.start_time >= start_dt, CaloriesData.start_time < end_dt
    ).scalar() or 0

    # 😴 수면 시간(분) — 끝난 날짜 기준
    sleeps = db.query(SleepData).filter(
        SleepData.uid == uid, SleepData.end_time >= start_dt, SleepData.end_time < end_dt
    ).all()
    sleep_minutes = int(_duration_seconds(sleeps) / 60) if sleeps else None

    # 🏃 운동 — 세션 수
    exercises = db.query(ExerciseData).filter(
        ExerciseData.uid == uid, ExerciseData.start_time >= start_dt, ExerciseData.start_time < end_dt
    ).all()

    # 🩸 평균 산소포화도
    avg_oxygen = db.query(func.avg(OxygenData.percentage)).filter(
        OxygenData.uid == uid, OxygenData.time >= start_dt, OxygenData.time < end_dt
    ).scalar()

    values = dict(
        steps=int(total_steps),
        distance_m=float(total_distance),
        calories_kcal=float(total_calories),
        avg_heart_rate=avg_hr,
        min_heart_rate=min_hr,
        max_heart_rate=max_hr,
        sleep_minutes=sleep_minutes,
        exercise_count=len(exercises),
        avg_oxygen=avg_oxygen,
    )

    daily = db.query(DailySummary).filter(DailySummary.uid == uid, DailySummary.date == target_date).first()
    if daily:
        for k, v in values.items():
            setattr(daily, k, v)
    else:
        daily = DailySummary(uid=uid, date=target_date, **values)
        db.add(daily)

    if commit:
        db.commit()
        db.refresh(daily)
    return daily
