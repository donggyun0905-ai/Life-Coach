import os
import sys
import tempfile

import pytest

# 테스트 전용 설정 — 앱 import 전에 지정해야 한다
_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["API_TOKEN"] = "test-token"
os.environ["ADMIN_TOKEN"] = "admin-token"
os.environ["PILL_UPLOAD_DIR"] = os.path.join(_tmp, "uploads")
os.environ.pop("GOOGLE_API_KEY", None)

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.schemas.database import Base, engine  # noqa: E402

AUTH = {"Authorization": "Bearer test-token"}


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c


def dev(uid):
    return {**AUTH, "X-DEVICE-TOKEN": uid}
