# app/core/limits.py
#
# 하루 단위 호출 횟수 제한 (메모리). 서버 프로세스 하나(uvicorn 워커 1개)를 전제로 한다.
# 재시작하면 초기화되지만, 목적은 외부 유료 API(Gemini) 남용과 기기 대량 등록을 막는 것이라 충분하다.

import threading
from collections import defaultdict

from fastapi import HTTPException

from .config import today_local


class DailyLimiter:
    def __init__(self, per_key: int, total: int, what: str):
        self.per_key = per_key
        self.total = total
        self.what = what
        self._lock = threading.Lock()
        self._day = None
        self._counts = defaultdict(int)
        self._total = 0

    def hit(self, key: str) -> None:
        """한 번 사용을 기록한다. 한도를 넘으면 429."""
        with self._lock:
            today = today_local()
            if self._day != today:
                self._day, self._counts, self._total = today, defaultdict(int), 0
            if self._total >= self.total or self._counts[key] >= self.per_key:
                raise HTTPException(status_code=429, detail=f"오늘 {self.what} 한도를 넘었어요. 내일 다시 시도해주세요.")
            self._counts[key] += 1
            self._total += 1

    def reset(self) -> None:
        with self._lock:
            self._day, self._counts, self._total = None, defaultdict(int), 0
