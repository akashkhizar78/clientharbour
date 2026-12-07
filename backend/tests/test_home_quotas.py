from datetime import date

from app.services.home import _same_period_last_month


def _lead(api, **kw):
    r = api.post("/api/leads", json={"name": "Lead", **kw})
    assert r.status_code == 201, r.text
    return r.json()


def _month():
    return date.today().strftime("%Y-%m")


def test_team_and_rep_quotas(as_user, team):
    m = as_user("manager")
    assert m.put("/api/goals", json={"month": _month(), "amount": 10000}).status_code == 200
    r = m.put("/api/goals", json={"month": _month(), "amount": 4000, "user_id": team["closer"].id})
    assert r.status_code == 200
    # updating the same quota does not duplicate it
    m.put("/api/goals", json={"month": _month(), "amount": 5000, "user_id": team["closer"].id})
    rows = m.get("/api/goals").json()
    assert sorted((r["user_id"] or 0, r["amount"]) for r in rows) == [(0, 10000), (team["closer"].id, 5000)]
    # quotas only for reps
    assert m.put("/api/goals", json={"month": _month(), "amount": 1, "user_id": team["admin"].id}).status_code == 422


def test_rep_sees_team_and_own_quota_only(as_user, team):
    m = as_user("manager")
    m.put("/api/goals", json={"month": _month(), "amount": 3000, "user_id": team["closer"].id})
    m.put("/api/goals", json={"month": _month(), "amount": 2000, "user_id": team["setter"].id})
    rows = as_user("setter").get("/api/goals").json()
    assert [r["user_id"] for r in rows] == [team["setter"].id]
    assert as_user("setter").put("/api/goals", json={"month": _month(), "amount": 1}).status_code == 403


def test_dashboard_uses_rep_quota_when_filtered(as_user, team):
    m = as_user("manager")
    m.put("/api/goals", json={"month": _month(), "amount": 10000})
    m.put("/api/goals", json={"month": _month(), "amount": 2000, "user_id": team["closer"].id})
    team_d = m.get("/api/dashboard").json()
    rep_d = m.get(f"/api/dashboard?rep_id={team['closer'].id}").json()
    assert team_d["money"]["revenue_goal"] == 10000
    assert rep_d["money"]["revenue_goal"] == 2000


def test_home_for_rep_and_manager(as_user, team):
    m = as_user("manager")
    m.put("/api/goals", json={"month": _month(), "amount": 1000, "user_id": team["closer"].id})
    lead = _lead(m, closer_id=team["closer"].id, deal_value=800)
    m.post(f"/api/leads/{lead['id']}/move", json={"status": "won", "deal_value": 800})
    _lead(m, closer_id=team["closer"].id, deal_value=2500)  # open key deal

    closer = as_user("closer").get("/api/home").json()
    assert closer["scope"] == "me" and closer["leaderboard"] is None
    assert closer["performance"]["closed_won"] == 800
    assert closer["performance"]["quota"] == 1000 and closer["performance"]["quota_attainment"] == 0.8
    assert closer["key_deals"][0]["amount"] == 2500
    assert closer["kpis"]["open_pipeline"]["value"] == 2500
    assert any(a["kind"] == "status_change" for a in closer["recent_activity"])

    mgr = m.get("/api/home").json()
    assert mgr["scope"] == "team" and mgr["leaderboard"]["closers"][0]["revenue"] == 800

    # a setter with no leads sees an empty, but valid, snapshot
    s = as_user("setter2").get("/api/home").json()
    assert s["key_deals"] == [] and s["performance"]["quota"] is None


def test_same_period_last_month_handles_short_months():
    assert _same_period_last_month(date(2026, 3, 31)) == (date(2026, 2, 1), date(2026, 2, 28))
    assert _same_period_last_month(date(2026, 1, 10)) == (date(2025, 12, 1), date(2025, 12, 10))
