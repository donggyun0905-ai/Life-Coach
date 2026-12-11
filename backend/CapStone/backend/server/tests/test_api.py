from datetime import datetime, timedelta
from io import BytesIO

from PIL import Image

from app.core.config import now_local
from app.routers import ingest as ingest_router
from tests.conftest import AUTH, dev

UID = "user_abc123"


# ---------- 인증 ----------
def test_ingest_requires_token(client):
    body = [{"uid": UID, "count": 10, "start_time": "2026-01-01T10:00:00", "end_time": "2026-01-01T10:15:00"}]
    assert client.post("/v1/ingest/steps", json=body).status_code == 401
    assert client.post("/v1/ingest/steps", json=body, headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.post("/v1/ingest/steps", json=body, headers=AUTH).status_code == 200


def test_data_requires_token(client):
    r = client.get("/v1/data/today-summary", headers={"X-DEVICE-TOKEN": UID})
    assert r.status_code == 401


def test_uid_enumeration_and_dump_are_admin_only(client):
    assert client.get("/v1/data/uids", headers=AUTH).status_code == 403
    assert client.get("/v1/view/steps").status_code == 403
    assert client.get("/v1/data/uids", headers={**AUTH, "X-ADMIN-TOKEN": "admin-token"}).status_code == 200
    assert client.get("/v1/view/steps", headers={"X-ADMIN-TOKEN": "admin-token"}).status_code == 200


def test_invalid_uid_rejected(client):
    assert client.get("/v1/data/today-summary", headers=dev("../../etc")).status_code == 400
    body = [{"uid": "a/b", "bpm": 70, "time": "2026-01-01T10:00:00"}]
    assert client.post("/v1/ingest/heartrate", json=body, headers=AUTH).status_code == 422


def test_value_validation(client):
    body = [{"uid": UID, "bpm": 9999, "time": "2026-01-01T10:00:00"}]
    assert client.post("/v1/ingest/heartrate", json=body, headers=AUTH).status_code == 422
    body = [{"uid": UID, "count": 5, "start_time": "2026-01-01T10:15:00", "end_time": "2026-01-01T10:00:00"}]
    assert client.post("/v1/ingest/steps", json=body, headers=AUTH).status_code == 422


# ---------- 집계 ----------
def test_utc_timestamps_are_grouped_by_korean_day(client):
    # 2026-01-01 23:30 UTC == 2026-01-02 08:30 KST → 1월 2일로 집계돼야 함
    body = [{"uid": UID, "count": 500, "start_time": "2026-01-01T23:30:00Z", "end_time": "2026-01-01T23:45:00Z"}]
    assert client.post("/v1/ingest/steps", json=body, headers=AUTH).status_code == 200
    r = client.get("/v1/data/me-summary?start_date=2026-01-01&end_date=2026-01-02", headers=dev(UID)).json()
    assert [(s["date"], s["steps"]) for s in r["summary"]] == [("2026-01-02", 500)]


def test_upsert_and_summary(client):
    h = AUTH
    step = {"uid": UID, "count": 100, "start_time": "2026-02-01T10:00:00", "end_time": "2026-02-01T10:15:00"}
    client.post("/v1/ingest/steps", json=[step], headers=h)
    client.post("/v1/ingest/steps", json=[{**step, "count": 150}], headers=h)  # 같은 구간 재전송 → 덮어쓰기
    client.post("/v1/ingest/heartrate", json=[
        {"uid": UID, "bpm": 60, "time": "2026-02-01T09:00:00"},
        {"uid": UID, "bpm": 80, "time": "2026-02-01T11:00:00"},
        {"uid": UID, "bpm": 90, "time": "2026-02-02T01:00:00"},  # 다음 날 — 예전엔 누락됨
    ], headers=h)
    client.post("/v1/ingest/sleep", json=[
        {"uid": UID, "title": "Sleep", "start_time": "2026-01-31T23:00:00", "end_time": "2026-02-01T06:30:00"}
    ], headers=h)
    client.post("/v1/ingest/exercise", json=[
        {"uid": UID, "exercise_type": "79", "start_time": "2026-02-01T18:00:00", "end_time": "2026-02-01T18:40:00"}
    ], headers=h)

    r = client.get("/v1/data/me-summary?start_date=2026-02-01&end_date=2026-02-02", headers=dev(UID)).json()
    d1, d2 = r["summary"]
    assert d1["steps"] == 150
    assert d1["avg_heart_rate"] == 70 and d1["min_heart_rate"] == 60 and d1["max_heart_rate"] == 80
    assert d1["sleep_minutes"] == 450  # SQLite에서도 수면 계산이 동작
    assert d1["exercise_count"] == 1
    assert d2["avg_heart_rate"] == 90


def test_users_cannot_see_each_other(client):
    client.post("/v1/ingest/steps", json=[
        {"uid": "alice_1", "count": 1, "start_time": "2026-03-01T10:00:00", "end_time": "2026-03-01T10:15:00"}
    ], headers=AUTH)
    r = client.get("/v1/data/me?type=steps&start_date=2026-03-01T00:00:00&end_date=2026-03-02T00:00:00",
                   headers=dev("bob_22")).json()
    assert r["record_count"] == 0


def test_range_limit(client):
    r = client.get("/v1/data/me-summary?start_date=2020-01-01&end_date=2026-01-01", headers=dev(UID))
    assert r.status_code == 400


# ---------- 알림 ----------
def test_alerts(client):
    now = now_local().replace(microsecond=0)
    assert client.get("/v1/data/alerts", headers=dev(UID)).json()["level"] == "unknown"

    client.post("/v1/ingest/heartrate", json=[{"uid": UID, "bpm": 72, "time": (now - timedelta(minutes=5)).isoformat()}], headers=AUTH)
    assert client.get("/v1/data/alerts", headers=dev(UID)).json()["level"] == "normal"

    client.post("/v1/ingest/heartrate", json=[{"uid": UID, "bpm": 150, "time": (now - timedelta(minutes=1)).isoformat()}], headers=AUTH)
    client.post("/v1/ingest/oxygen", json=[{"uid": UID, "percentage": 93, "time": now.isoformat()}], headers=AUTH)
    r = client.get("/v1/data/alerts", headers=dev(UID)).json()
    assert r["level"] == "danger"
    assert {a["type"] for a in r["alerts"]} >= {"heart_rate", "oxygen"}


def test_alerts_stale_data(client):
    old = now_local() - timedelta(hours=30)
    client.post("/v1/ingest/steps", json=[{"uid": UID, "count": 5, "start_time": old.isoformat(),
                                            "end_time": (old + timedelta(minutes=15)).isoformat()}], headers=AUTH)
    r = client.get("/v1/data/alerts", headers=dev(UID)).json()
    assert any(a["type"] == "no_data" and a["level"] == "warn" for a in r["alerts"])


# ---------- AI 리포트 ----------
def test_ai_report(client):
    today = now_local().date()
    items = []
    for i in range(12):
        d = datetime.combine(today - timedelta(days=i), datetime.min.time()) + timedelta(hours=10)
        items.append({"uid": UID, "count": 3000 + i * 100, "start_time": d.isoformat(),
                      "end_time": (d + timedelta(minutes=15)).isoformat()})
    client.post("/v1/ingest/steps", json=items, headers=AUTH)
    r = client.get("/v1/ai/report", headers=dev(UID)).json()
    assert "prediction" in r and r["prediction"]["predicted_steps"] > 0


# ---------- 알약 ----------
def _png():
    buf = BytesIO()
    Image.new("RGB", (8, 8), "white").save(buf, "PNG")
    return buf.getvalue()


def test_pill_upload_validation(client):
    files = {"file": ("x.png", b"not an image", "image/png")}
    assert client.post("/v1/ingest/pill_image", data={"uid": UID}, files=files, headers=AUTH).status_code == 400
    files = {"file": ("x.png", _png(), "image/png")}
    assert client.post("/v1/ingest/pill_image", data={"uid": "../../x"}, files=files, headers=AUTH).status_code == 400
    assert client.post("/v1/ingest/pill_image", data={"uid": UID}, files=files).status_code == 401


def test_pill_flow_and_ownership(client, monkeypatch):
    monkeypatch.setattr(ingest_router, "analyze_pill_image_llm", lambda path: {
        "pill_name": "타이레놀", "appearance": "흰색 원형", "main_usage": "해열진통", "warning": "과다복용 주의", "extra_advice": "-"})
    files = {"file": ("../../evil.png", _png(), "image/png")}
    r = client.post("/v1/ingest/pill_image", data={"uid": UID}, files=files, headers=AUTH).json()
    assert r["ok"] and r["pill_name"] == "타이레놀" and "image_path" not in r
    pid = r["id"]

    lst = client.get(f"/v1/ingest/pill_list?uid={UID}", headers=AUTH).json()
    assert len(lst) == 1 and "image_path" not in lst[0]

    # 복약 체크 저장
    assert client.put(f"/v1/meds/doses?uid={UID}", json={"pill_id": pid, "slot": "morning", "taken": True}, headers=AUTH).status_code == 200
    doses = client.get(f"/v1/meds/doses?uid={UID}", headers=AUTH).json()["doses"]
    assert doses[str(pid)]["morning"] is True and doses[str(pid)]["noon"] is False
    # 남의 약은 체크 불가
    assert client.put("/v1/meds/doses?uid=other_user", json={"pill_id": pid, "slot": "noon", "taken": True}, headers=AUTH).status_code == 404

    # 다른 uid로는 삭제 불가 (IDOR 방지)
    assert client.delete(f"/v1/ingest/pill/{pid}?uid=other_user", headers=AUTH).status_code == 404
    assert client.delete(f"/v1/ingest/pill/{pid}?uid={UID}", headers=AUTH).status_code == 200
    assert client.get(f"/v1/ingest/pill_list?uid={UID}", headers=AUTH).json() == []


def test_pill_llm_error_does_not_store(client, monkeypatch):
    monkeypatch.setattr(ingest_router, "analyze_pill_image_llm", lambda path: {"error": "no_api_key"})
    files = {"file": ("a.png", _png(), "image/png")}
    r = client.post("/v1/ingest/pill_image", data={"uid": UID}, files=files, headers=AUTH).json()
    assert r == {"ok": False, "uid": UID, "llm_error": "no_api_key"}
    assert client.get(f"/v1/ingest/pill_list?uid={UID}", headers=AUTH).json() == []


def test_fcm_requires_token(client):
    assert client.post("/v1/fcm/register", json={"uid": UID, "token": "x" * 20}).status_code == 401
    assert client.post("/v1/fcm/register", json={"uid": UID, "token": "x" * 20}, headers=AUTH).status_code == 200


def test_cors_and_headers(client):
    r = client.get("/", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in r.headers
    r = client.get("/", headers={"Origin": "http://localhost:3000"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert r.headers["x-content-type-options"] == "nosniff"
