from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import PASSWORD


def test_login_sets_httponly_session_and_csrf_cookie(team):
    c = TestClient(app)
    r = c.post("/api/auth/login", json={"email": "admin@test.io", "password": PASSWORD})
    assert r.status_code == 200
    assert "password_hash" not in r.text
    set_cookie = ";".join(r.headers.get_list("set-cookie"))
    assert "ch_session=" in set_cookie and "HttpOnly" in set_cookie
    assert "ch_csrf=" in set_cookie
    assert c.get("/api/auth/me").json()["email"] == "admin@test.io"


def test_wrong_password_and_unknown_email_look_the_same(team):
    c = TestClient(app)
    a = c.post("/api/auth/login", json={"email": "admin@test.io", "password": "nope-nope-nope"})
    b = c.post("/api/auth/login", json={"email": "ghost@test.io", "password": "nope-nope-nope"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()


def test_login_rate_limit(team):
    c = TestClient(app)
    for _ in range(5):
        c.post("/api/auth/login", json={"email": "admin@test.io", "password": "wrong-password"})
    r = c.post("/api/auth/login", json={"email": "admin@test.io", "password": PASSWORD})
    assert r.status_code == 429


def test_csrf_required_for_writes(as_user):
    api = as_user("admin")
    r = api.c.post("/api/leads", json={"name": "No CSRF"})  # no header
    assert r.status_code == 403
    r = api.c.post("/api/leads", json={"name": "Bad CSRF"}, headers={"X-CSRF-Token": "forged"})
    assert r.status_code == 403
    assert api.post("/api/leads", json={"name": "Good"}).status_code == 201


def test_unauthenticated_requests_rejected(team):
    c = TestClient(app)
    assert c.get("/api/leads").status_code == 401
    assert c.get("/api/dashboard").status_code == 401


def test_logout_revokes_session(as_user):
    api = as_user("admin")
    assert api.post("/api/auth/logout").status_code == 204
    assert api.get("/api/auth/me").status_code == 401


def test_deactivated_user_loses_access(as_user, team):
    admin, setter = as_user("admin"), as_user("setter")
    assert setter.get("/api/auth/me").status_code == 200
    assert admin.patch(f"/api/users/{team['setter'].id}", json={"is_active": False}).status_code == 200
    assert setter.get("/api/auth/me").status_code == 401


def test_security_headers_present(as_user):
    r = as_user("admin").get("/api/auth/me")
    assert r.headers["X-Frame-Options"] == "DENY"
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert "default-src 'none'" in r.headers["Content-Security-Policy"]


def test_docs_disabled_outside_development(team):
    assert TestClient(app).get("/api/docs").status_code == 404


def test_password_rules(as_user):
    admin = as_user("admin")
    r = admin.post("/api/users", json={"email": "x@test.io", "full_name": "X", "role": "setter", "password": "short"})
    assert r.status_code == 422


def test_admin_cannot_demote_self(as_user, team):
    r = as_user("admin").patch(f"/api/users/{team['admin'].id}", json={"role": "setter"})
    assert r.status_code == 400


def test_audit_log_records_login(as_user):
    admin = as_user("admin")
    actions = [r["action"] for r in admin.get("/api/users/audit").json()]
    assert "login" in actions
