import os

os.environ["DATABASE_URL"] = "sqlite:///./test_clientharbour.db"
os.environ["COOKIE_SECURE"] = "false"
os.environ["AI_PROVIDER"] = "off"
os.environ["ANTHROPIC_API_KEY"] = ""

from decimal import Decimal  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.api.auth import login_limiter  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402

PASSWORD = "correct-horse-battery"
_HASH = hash_password(PASSWORD)


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    login_limiter.clear()
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture
def db():
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture
def team(db):
    users = {}
    for key, role, pct in [
        ("admin", "admin", 0),
        ("manager", "manager", 0),
        ("setter", "setter", 5),
        ("setter2", "setter", 5),
        ("closer", "closer", 10),
    ]:
        u = User(email=f"{key}@test.io", full_name=key.title(), role=role, password_hash=_HASH,
                 default_commission_pct=Decimal(pct))
        db.add(u)
        users[key] = u
    db.commit()
    return users


class Api:
    """TestClient wrapper that signs in and sends the CSRF header automatically."""

    def __init__(self, email: str):
        self.c = TestClient(app)
        r = self.c.post("/api/auth/login", json={"email": email, "password": PASSWORD})
        assert r.status_code == 200, r.text
        self.h = {"X-CSRF-Token": self.c.cookies.get("ch_csrf")}

    def get(self, url, **kw):
        return self.c.get(url, **kw)

    def post(self, url, **kw):
        return self.c.post(url, headers=self.h, **kw)

    def patch(self, url, **kw):
        return self.c.patch(url, headers=self.h, **kw)

    def put(self, url, **kw):
        return self.c.put(url, headers=self.h, **kw)

    def delete(self, url, **kw):
        return self.c.delete(url, headers=self.h, **kw)


@pytest.fixture
def as_user(team):
    def make(key: str) -> Api:
        return Api(f"{key}@test.io")

    return make
