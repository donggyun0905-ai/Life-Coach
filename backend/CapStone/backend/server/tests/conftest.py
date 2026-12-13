import os
import sys
import tempfile

import pytest

# 테스트 전용 설정 — 앱 import 전에 지정해야 한다
_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["ADMIN_TOKEN"] = "admin-token"
os.environ["PILL_UPLOAD_DIR"] = os.path.join(_tmp, "uploads")
os.environ.pop("GOOGLE_API_KEY", None)

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.schemas.database import Base, engine  # noqa: E402

from app.routers import devices as devices_router  # noqa: E402
from app.routers import fcm as fcm_router  # noqa: E402
from app.routers import ingest as ingest_router  # noqa: E402


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    for limiter in (devices_router.register_limiter, ingest_router.pill_limiter, fcm_router.push_limiter):
        limiter.reset()
    with TestClient(app) as c:
        yield c


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


class Device:
    """테스트용 등록 기기: .dev = 앱 헤더(device_token), .share = 공유 코드 헤더"""

    def __init__(self, client):
        r = client.post("/v1/devices/register")
        assert r.status_code == 201, r.text
        body = r.json()
        self.uid = body["uid"]
        self.device_token = body["device_token"]
        self.share_code = body["share_code"]
        self.dev = bearer(self.device_token)
        self.share = bearer(self.share_code)


@pytest.fixture()
def alice(client):
    return Device(client)


@pytest.fixture()
def bob(client):
    return Device(client)
