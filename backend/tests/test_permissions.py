def _lead(api, **kw):
    r = api.post("/api/leads", json={"name": "Lead", **kw})
    assert r.status_code == 201, r.text
    return r.json()


def test_setter_only_sees_own_leads(as_user, team):
    manager, s1, s2 = as_user("manager"), as_user("setter"), as_user("setter2")
    mine = _lead(s1, name="Mine")
    theirs = _lead(s2, name="Theirs")
    assert mine["setter_id"] == team["setter"].id  # forced to self
    names = [x["name"] for x in s1.get("/api/leads").json()]
    assert names == ["Mine"]
    assert s1.get(f"/api/leads/{theirs['id']}").status_code == 404
    assert s1.patch(f"/api/leads/{theirs['id']}", json={"company": "x"}).status_code == 404
    assert len(manager.get("/api/leads").json()) == 2


def test_rep_cannot_change_commission_or_record_refund(as_user):
    s1 = as_user("setter")
    lead = _lead(s1)
    assert s1.patch(f"/api/leads/{lead['id']}", json={"setter_commission_pct": 50}).status_code == 403
    r = s1.post(f"/api/leads/{lead['id']}/payments", json={"kind": "refund", "amount": 10, "paid_on": "2026-01-01"})
    assert r.status_code == 403
    r = s1.post(f"/api/leads/{lead['id']}/payments", json={"kind": "deposit", "amount": 10, "paid_on": "2026-01-01"})
    assert r.status_code == 201


def test_rep_cannot_delete_or_admin_things(as_user, team):
    s1 = as_user("setter")
    lead = _lead(s1)
    assert s1.delete(f"/api/leads/{lead['id']}").status_code == 403
    assert s1.patch("/api/settings", json={"currency": "USD"}).status_code == 403
    assert s1.get("/api/users/full").status_code == 403
    assert s1.get("/api/users/audit").status_code == 403
    assert s1.put("/api/goals", json={"month": "2026-12", "amount": 1000}).status_code == 403
    assert s1.put("/api/daily", json={"day": "2026-01-02", "dials": 1, "conversations": 1,
                                      "user_id": team["setter2"].id}).status_code == 403


def test_manager_cannot_manage_users_or_settings(as_user):
    m = as_user("manager")
    assert m.patch("/api/settings", json={"currency": "USD"}).status_code == 403
    assert m.post("/api/users", json={"email": "n@test.io", "full_name": "N", "role": "admin",
                                      "password": "long-enough-pass"}).status_code == 403


def test_rep_dashboard_is_scoped_to_self(as_user, team):
    admin, s1 = as_user("admin"), as_user("setter")
    lead = _lead(admin, setter_id=team["setter2"].id, closer_id=team["closer"].id)
    admin.post(f"/api/leads/{lead['id']}/payments", json={"kind": "deposit", "amount": 1000, "paid_on": "2026-12-01"})
    d = s1.get("/api/dashboard?date_from=2026-12-01&date_to=2026-12-31&rep_id=" + str(team["setter2"].id)).json()
    assert d["filters"]["rep_id"] == team["setter"].id  # rep_id override ignored
    assert d["money"]["cash_collected"] == 0
    assert d["money"]["commissions"] == []


def test_settings_validation(as_user):
    admin = as_user("admin")
    assert admin.patch("/api/settings", json={"booking_lag_days": -1}).status_code == 422
    assert admin.patch("/api/settings", json={"unknown_key": 1}).status_code == 422
    assert admin.patch("/api/settings", json={"theme": "neon"}).status_code == 422
    assert admin.patch("/api/settings", json={"theme": "nord"}).json()["theme"] == "nord"
    r = admin.patch("/api/settings", json={"booking_lag_days": 5, "currency": "USD"})
    assert r.status_code == 200 and r.json()["booking_lag_days"] == 5
