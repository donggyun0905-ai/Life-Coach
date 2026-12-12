from datetime import datetime, timedelta
from io import BytesIO

from PIL import Image

from app.core.config import now_local
from app.routers import devices as devices_router
from app.routers import ingest as ingest_router
from tests.conftest import Device, bearer

STEP = {"count": 10, "start_time": "2026-01-01T10:00:00", "end_time": "2026-01-01T10:15:00"}


# ---------- 기기 등록 · 인증 ----------
def test_register_returns_distinct_tokens(client):
    r = client.post("/v1/devices/register")
    assert r.status_code == 201
    b = r.json()
    assert b["uid"].startswith("lc-")
    assert b["device_token"].startswith("lcd_") and b["share_code"].startswith("lcs_")
    assert len(b["share_code"]) == 36
    assert client.get("/v1/devices/me", headers=bearer(b["device_token"])).json() == {"uid": b["uid"], "scope": "device"}
    assert client.get("/v1/devices/me", headers=bearer(b["share_code"])).json() == {"uid": b["uid"], "scope": "share"}


def test_tokens_are_not_stored_in_plain_text(client, alice):
    from app.models.device import Device as DeviceRow
    from app.schemas.database import SessionLocal

    with SessionLocal() as db:
        row = db.get(DeviceRow, alice.uid)
        assert alice.device_token not in (row.device_token_hash, row.share_code_hash)
        assert alice.share_code not in (row.device_token_hash, row.share_code_hash)


def test_requests_without_valid_token_are_rejected(client, alice):
    assert client.post("/v1/ingest/steps", json=[STEP]).status_code == 401
    for bad in ("wrong", "lcd_wrong", "lcs_wrong", alice.uid, "x" * 200):
        assert client.post("/v1/ingest/steps", json=[STEP], headers=bearer(bad)).status_code == 401
        assert client.get("/v1/data/today-summary", headers=bearer(bad)).status_code == 401
    # 예전 방식(uid를 헤더로)은 더 이상 통하지 않는다
    assert client.get("/v1/data/today-summary", headers={"X-DEVICE-TOKEN": alice.uid}).status_code == 401


def test_share_code_cannot_ingest(client, alice):
    assert client.post("/v1/ingest/steps", json=[STEP], headers=alice.share).status_code == 403
    assert client.post("/v1/ingest/steps", json=[STEP], headers=alice.dev).status_code == 200


def test_cannot_write_for_another_uid(client, alice, bob):
    r = client.post("/v1/ingest/steps", json=[{**STEP, "uid": bob.uid}], headers=alice.dev)
    assert r.status_code == 403
    assert client.get("/v1/data/today-summary", headers=bob.share).json()["has_summary"] is False


def test_body_uid_is_optional_and_must_match(client, alice):
    assert client.post("/v1/ingest/steps", json=[{**STEP, "uid": alice.uid}], headers=alice.dev).status_code == 200
    assert client.post("/v1/ingest/steps", json=[STEP], headers=alice.dev).status_code == 200


def test_rotate_share_code(client, alice):
    assert client.post("/v1/devices/share-code", headers=alice.share).status_code == 403
    r = client.post("/v1/devices/share-code", headers=alice.dev)
    assert r.status_code == 200
    new = r.json()["share_code"]
    assert new != alice.share_code
    assert client.get("/v1/devices/me", headers=alice.share).status_code == 401
    assert client.get("/v1/devices/me", headers=bearer(new)).json()["uid"] == alice.uid


def test_register_rate_limit(client, monkeypatch):
    monkeypatch.setattr(devices_router.register_limiter, "per_key", 2)
    assert client.post("/v1/devices/register").status_code == 201
    assert client.post("/v1/devices/register").status_code == 201
    assert client.post("/v1/devices/register").status_code == 429


def test_uid_enumeration_and_dump_are_admin_only(client, alice):
    assert client.get("/v1/data/uids", headers=alice.dev).status_code == 403
    assert client.get("/v1/view/steps").status_code == 403
    assert client.get("/v1/data/uids", headers={"X-ADMIN-TOKEN": "admin-token"}).status_code == 200
    assert client.get("/v1/view/steps", headers={"X-ADMIN-TOKEN": "admin-token"}).status_code == 200


def test_invalid_body_uid_rejected(client, alice):
    body = [{"uid": "a/b", "bpm": 70, "time": "2026-01-01T10:00:00"}]
    assert client.post("/v1/ingest/heartrate", json=body, headers=alice.dev).status_code == 422


def test_value_validation(client, alice):
    body = [{"bpm": 9999, "time": "2026-01-01T10:00:00"}]
    assert client.post("/v1/ingest/heartrate", json=body, headers=alice.dev).status_code == 422
    body = [{"count": 5, "start_time": "2026-01-01T10:15:00", "end_time": "2026-01-01T10:00:00"}]
    assert client.post("/v1/ingest/steps", json=body, headers=alice.dev).status_code == 422


# ---------- 집계 ----------
def test_utc_timestamps_are_grouped_by_korean_day(client, alice):
    # 2026-01-01 23:30 UTC == 2026-01-02 08:30 KST → 1월 2일로 집계돼야 함
    body = [{"count": 500, "start_time": "2026-01-01T23:30:00Z", "end_time": "2026-01-01T23:45:00Z"}]
    assert client.post("/v1/ingest/steps", json=body, headers=alice.dev).status_code == 200
    r = client.get("/v1/data/me-summary?start_date=2026-01-01&end_date=2026-01-02", headers=alice.share).json()
    assert [(s["date"], s["steps"]) for s in r["summary"]] == [("2026-01-02", 500)]


def test_upsert_and_summary(client, alice):
    h = alice.dev
    step = {"count": 100, "start_time": "2026-02-01T10:00:00", "end_time": "2026-02-01T10:15:00"}
    client.post("/v1/ingest/steps", json=[step], headers=h)
    client.post("/v1/ingest/steps", json=[{**step, "count": 150}], headers=h)  # 같은 구간 재전송 → 덮어쓰기
    client.post("/v1/ingest/heartrate", json=[
        {"bpm": 60, "time": "2026-02-01T09:00:00"},
        {"bpm": 80, "time": "2026-02-01T11:00:00"},
        {"bpm": 90, "time": "2026-02-02T01:00:00"},  # 다음 날 — 예전엔 누락됨
    ], headers=h)
    client.post("/v1/ingest/sleep", json=[
        {"title": "Sleep", "start_time": "2026-01-31T23:00:00", "end_time": "2026-02-01T06:30:00"}
    ], headers=h)
    client.post("/v1/ingest/exercise", json=[
        {"exercise_type": "79", "start_time": "2026-02-01T18:00:00", "end_time": "2026-02-01T18:40:00"}
    ], headers=h)

    r = client.get("/v1/data/me-summary?start_date=2026-02-01&end_date=2026-02-02", headers=alice.share).json()
    assert r["uid"] == alice.uid
    d1, d2 = r["summary"]
    assert d1["steps"] == 150
    assert d1["avg_heart_rate"] == 70 and d1["min_heart_rate"] == 60 and d1["max_heart_rate"] == 80
    assert d1["sleep_minutes"] == 450  # SQLite에서도 수면 계산이 동작
    assert d1["exercise_count"] == 1
    assert d2["avg_heart_rate"] == 90


def test_users_cannot_see_each_other(client, alice, bob):
    client.post("/v1/ingest/steps", json=[
        {"count": 1, "start_time": "2026-03-01T10:00:00", "end_time": "2026-03-01T10:15:00"}
    ], headers=alice.dev)
    q = "/v1/data/me?type=steps&start_date=2026-03-01T00:00:00&end_date=2026-03-02T00:00:00"
    assert client.get(q, headers=alice.share).json()["record_count"] == 1
    assert client.get(q, headers=bob.share).json()["record_count"] == 0
    # 쿼리에 남의 uid를 붙여도 무시된다
    assert client.get(q + f"&uid={alice.uid}", headers=bob.share).json()["record_count"] == 0


def test_range_limit(client, alice):
    r = client.get("/v1/data/me-summary?start_date=2020-01-01&end_date=2026-01-01", headers=alice.share)
    assert r.status_code == 400


# ---------- 알림 ----------
def test_alerts(client, alice):
    now = now_local().replace(microsecond=0)
    assert client.get("/v1/data/alerts", headers=alice.share).json()["level"] == "unknown"

    client.post("/v1/ingest/heartrate", json=[{"bpm": 72, "time": (now - timedelta(minutes=5)).isoformat()}], headers=alice.dev)
    assert client.get("/v1/data/alerts", headers=alice.share).json()["level"] == "normal"

    client.post("/v1/ingest/heartrate", json=[{"bpm": 150, "time": (now - timedelta(minutes=1)).isoformat()}], headers=alice.dev)
    client.post("/v1/ingest/oxygen", json=[{"percentage": 93, "time": now.isoformat()}], headers=alice.dev)
    r = client.get("/v1/data/alerts", headers=alice.share).json()
    assert r["level"] == "danger"
    assert {a["type"] for a in r["alerts"]} >= {"heart_rate", "oxygen"}


def test_alerts_stale_data(client, alice):
    old = now_local() - timedelta(hours=30)
    client.post("/v1/ingest/steps", json=[{"count": 5, "start_time": old.isoformat(),
                                            "end_time": (old + timedelta(minutes=15)).isoformat()}], headers=alice.dev)
    r = client.get("/v1/data/alerts", headers=alice.share).json()
    assert any(a["type"] == "no_data" and a["level"] == "warn" for a in r["alerts"])


# ---------- AI 리포트 ----------
def test_ai_report(client, alice):
    today = now_local().date()
    items = []
    for i in range(12):
        d = datetime.combine(today - timedelta(days=i), datetime.min.time()) + timedelta(hours=10)
        items.append({"count": 3000 + i * 100, "start_time": d.isoformat(),
                      "end_time": (d + timedelta(minutes=15)).isoformat()})
    client.post("/v1/ingest/steps", json=items, headers=alice.dev)
    r = client.get("/v1/ai/report", headers=alice.share).json()
    assert "prediction" in r and r["prediction"]["predicted_steps"] > 0


# ---------- 알약 ----------
def _png():
    buf = BytesIO()
    Image.new("RGB", (8, 8), "white").save(buf, "PNG")
    return buf.getvalue()


def _fake_llm(path):
    return {"pill_name": "타이레놀", "appearance": "흰색 원형", "main_usage": "해열진통", "warning": "과다복용 주의", "extra_advice": "-"}


def test_pill_upload_validation(client, alice):
    files = {"file": ("x.png", b"not an image", "image/png")}
    assert client.post("/v1/ingest/pill_image", files=files, headers=alice.share).status_code == 400
    files = {"file": ("x.png", _png(), "image/png")}
    assert client.post("/v1/ingest/pill_image", files=files).status_code == 401


def test_pill_flow_and_ownership(client, monkeypatch, alice, bob):
    monkeypatch.setattr(ingest_router, "analyze_pill_image_llm", _fake_llm)
    files = {"file": ("../../evil.png", _png(), "image/png")}
    # 예전 앱처럼 폼에 남의 uid를 넣어도 무시되고 토큰의 주인에게 저장된다
    r = client.post("/v1/ingest/pill_image", data={"uid": bob.uid}, files=files, headers=alice.share).json()
    assert r["ok"] and r["pill_name"] == "타이레놀" and "image_path" not in r and r["uid"] == alice.uid
    pid = r["id"]

    lst = client.get("/v1/ingest/pill_list", headers=alice.share).json()
    assert len(lst) == 1 and "image_path" not in lst[0]
    assert client.get("/v1/ingest/pill_list", headers=bob.share).json() == []

    # 복약 체크 저장 (공유 코드로 가족이 체크할 수 있음)
    assert client.put("/v1/meds/doses", json={"pill_id": pid, "slot": "morning", "taken": True}, headers=alice.share).status_code == 200
    doses = client.get("/v1/meds/doses", headers=alice.dev).json()["doses"]
    assert doses[str(pid)]["morning"] is True and doses[str(pid)]["noon"] is False
    # 남의 약은 체크·삭제 불가 (IDOR 방지)
    assert client.put("/v1/meds/doses", json={"pill_id": pid, "slot": "noon", "taken": True}, headers=bob.share).status_code == 404
    assert client.delete(f"/v1/ingest/pill/{pid}", headers=bob.share).status_code == 404
    assert client.delete(f"/v1/ingest/pill/{pid}?uid={alice.uid}", headers=bob.dev).status_code == 404

    assert client.delete(f"/v1/ingest/pill/{pid}", headers=alice.share).status_code == 200
    assert client.get("/v1/ingest/pill_list", headers=alice.share).json() == []


def test_pill_daily_limit(client, monkeypatch, alice, bob):
    monkeypatch.setattr(ingest_router, "analyze_pill_image_llm", _fake_llm)
    monkeypatch.setattr(ingest_router.pill_limiter, "per_key", 2)
    files = lambda: {"file": ("a.png", _png(), "image/png")}  # noqa: E731
    for _ in range(2):
        assert client.post("/v1/ingest/pill_image", files=files(), headers=alice.share).status_code == 200
    assert client.post("/v1/ingest/pill_image", files=files(), headers=alice.share).status_code == 429
    assert client.post("/v1/ingest/pill_image", files=files(), headers=bob.share).status_code == 200


def test_pill_llm_error_does_not_store(client, monkeypatch, alice):
    monkeypatch.setattr(ingest_router, "analyze_pill_image_llm", lambda path: {"error": "no_api_key"})
    files = {"file": ("a.png", _png(), "image/png")}
    r = client.post("/v1/ingest/pill_image", files=files, headers=alice.share).json()
    assert r == {"ok": False, "uid": alice.uid, "llm_error": "no_api_key"}
    assert client.get("/v1/ingest/pill_list", headers=alice.share).json() == []


def test_fcm_register_requires_device_token(client, alice):
    body = {"token": "x" * 20}
    assert client.post("/v1/fcm/register", json=body).status_code == 401
    assert client.post("/v1/fcm/register", json=body, headers=alice.share).status_code == 403
    assert client.post("/v1/fcm/register", json=body, headers=alice.dev).status_code == 200


def test_cors_and_headers(client):
    r = client.get("/", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in r.headers
    r = client.get("/", headers={"Origin": "http://localhost:3000"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert r.headers["x-content-type-options"] == "nosniff"


def test_second_device_fixture_is_independent(client):
    a, b = Device(client), Device(client)
    assert a.uid != b.uid and a.share_code != b.share_code
