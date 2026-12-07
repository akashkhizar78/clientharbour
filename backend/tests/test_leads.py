from app.api.admin import _safe_cell


def _lead(api, **kw):
    r = api.post("/api/leads", json={"name": "Jane Prospect", **kw})
    assert r.status_code == 201, r.text
    return r.json()


def test_commission_defaults_come_from_rep_profile(as_user, team):
    lead = _lead(as_user("manager"), setter_id=team["setter"].id, closer_id=team["closer"].id)
    assert lead["setter_commission_pct"] == 5 and lead["closer_commission_pct"] == 10


def test_lost_requires_reason(as_user):
    api = as_user("manager")
    lead = _lead(api)
    assert api.post(f"/api/leads/{lead['id']}/move", json={"status": "lost"}).status_code == 422
    r = api.post(f"/api/leads/{lead['id']}/move", json={"status": "lost", "loss_reason": "Price"})
    assert r.status_code == 200 and r.json()["lost_at"] is not None
    # Moving back out clears the reason and date
    r = api.post(f"/api/leads/{lead['id']}/move", json={"status": "follow_up"}).json()
    assert r["loss_reason"] is None and r["lost_at"] is None


def test_won_requires_value_and_sets_sale_type(as_user):
    api = as_user("manager")
    lead = _lead(api)
    assert api.post(f"/api/leads/{lead['id']}/move", json={"status": "won"}).status_code == 422
    api.post(f"/api/leads/{lead['id']}/meetings", json={"scheduled_for": "2030-01-01T10:00:00Z"})
    mid = api.get(f"/api/leads/{lead['id']}").json()["meetings"][0]["id"]
    api.patch(f"/api/meetings/{mid}", json={"status": "show"})
    r = api.post(f"/api/leads/{lead['id']}/move", json={"status": "won", "deal_value": 2500}).json()
    assert r["status"] == "won" and r["deal_value"] == 2500
    assert r["sale_type"] == "one_call" and r["offer_made"] is True and r["won_at"]


def test_deposit_move_creates_payment(as_user):
    api = as_user("manager")
    lead = _lead(api, deal_value=3000)
    assert api.post(f"/api/leads/{lead['id']}/move", json={"status": "deposit"}).status_code == 422
    r = api.post(f"/api/leads/{lead['id']}/move",
                 json={"status": "deposit", "deposit_amount": 900, "deposit_date": "2026-12-01"}).json()
    assert r["deposits"] == 900 and r["cash_collected"] == 900 and r["balance_due"] == 2100
    assert r["payments"][0]["kind"] == "deposit"


def test_paid_in_full_and_earnings(as_user, team):
    api = as_user("manager")
    lead = _lead(api, setter_id=team["setter"].id, closer_id=team["closer"].id, deal_value=1000)
    lid = lead["id"]
    api.post(f"/api/leads/{lid}/payments", json={"kind": "deposit", "amount": 400, "paid_on": "2026-11-01"})
    api.post(f"/api/leads/{lid}/payments", json={"kind": "payment", "amount": 600, "paid_on": "2026-11-11"})
    r = api.post(f"/api/leads/{lid}/payments", json={"kind": "refund", "amount": 100, "paid_on": "2026-11-20"}).json()
    assert r["paid_in_full_on"] == "2026-11-11" and r["days_to_collect"] == 10
    assert r["setter_earnings"] == 45.0  # (1000 - 100) x 5%
    assert r["closer_earnings"] == 90.0


def test_rep_sees_only_own_earnings(as_user, team):
    lead = _lead(as_user("manager"), setter_id=team["setter"].id, closer_id=team["closer"].id)
    r = as_user("setter").get(f"/api/leads/{lead['id']}").json()
    assert r["setter_earnings"] == 0 and r["closer_earnings"] is None


def test_logging_activity_updates_last_touch_and_first_contact(as_user):
    api = as_user("setter")
    lead = _lead(api)
    assert lead["last_touch_at"] is None and lead["first_contact_at"] is None
    r = api.post(f"/api/leads/{lead['id']}/activities", json={"kind": "call", "body": "Left voicemail"}).json()
    assert r["last_touch_at"] and r["first_contact_at"]
    assert r["activities"][0]["body"] == "Left voicemail"


def test_reschedule_keeps_history(as_user):
    api = as_user("setter")
    lead = _lead(api)
    r = api.post(f"/api/leads/{lead['id']}/meetings", json={"scheduled_for": "2030-01-03T10:00:00+02:00"}).json()
    mid = r["meetings"][0]["id"]
    assert r["meetings"][0]["scheduled_for"].startswith("2030-01-03T08:00")  # stored as UTC
    r = api.post(f"/api/meetings/{mid}/reschedule", json={"scheduled_for": "2030-01-05T10:00:00Z", "by": "them"}).json()
    assert [m["status"] for m in r["meetings"]] == ["rescheduled_them", "scheduled"]
    assert r["meeting"]["scheduled_for"].startswith("2030-01-05")
    assert r["meeting_count"] == 2


def test_booking_lag_flag(as_user):
    api = as_user("manager")
    lead = _lead(api)
    r = api.post(f"/api/leads/{lead['id']}/meetings", json={"scheduled_for": "2099-01-01T10:00:00Z"}).json()
    assert r["flags"]["booking_lag"] is True
    flagged = api.get("/api/leads?flagged=true").json()
    assert [x["id"] for x in flagged] == [lead["id"]]


def test_search_and_filters(as_user):
    api = as_user("manager")
    _lead(api, name="Alpha Oy", source="Instagram")
    _lead(api, name="Beta Ltd", source="Referral")
    assert [x["name"] for x in api.get("/api/leads?q=alpha").json()] == ["Alpha Oy"]
    assert [x["name"] for x in api.get("/api/leads?source=Referral").json()] == ["Beta Ltd"]


def test_cannot_create_closed_lead_directly(as_user):
    r = as_user("manager").post("/api/leads", json={"name": "X", "status": "won"})
    assert r.status_code == 422


def test_delete_is_hard_and_audited(as_user):
    admin = as_user("admin")
    lead = _lead(admin)
    admin.post(f"/api/leads/{lead['id']}/payments", json={"kind": "deposit", "amount": 5, "paid_on": "2026-01-01"})
    assert admin.get(f"/api/leads/{lead['id']}/gdpr-export").status_code == 200
    assert admin.delete(f"/api/leads/{lead['id']}").status_code == 204
    assert admin.get(f"/api/leads/{lead['id']}").status_code == 404
    actions = [r["action"] for r in admin.get("/api/users/audit").json()]
    assert "lead_erase" in actions and "lead_gdpr_export" in actions


def test_csv_import_dry_run_duplicates_and_commit(as_user):
    api = as_user("setter")
    _lead(api, email="taken@example.com")
    csv_bytes = (
        b"Lead Name,Email,Phone #,Source,Status,Total Deal Value,Mystery\n"
        b"Ann,ann@example.com,+358 40 111 2222,Instagram,New,,x\n"
        b"Bob,taken@example.com,,Referral,Proposal,,x\n"
        b"Cid,cid@example.com,040 111 2222,Website,New,,x\n"
        b",nobody@example.com,,,,,x\n"
        b"Dee,dee@example.com,,Website,Banana,,x\n"
    )
    files = {"file": ("leads.csv", csv_bytes, "text/csv")}
    r = api.post("/api/import?dry_run=true", files=files).json()
    # Ann is ready; the row with no name gets one from its email address ("Nobody")
    assert r["ready"] == 2 and r["created"] == 0
    assert {d["name"] for d in r["duplicates"]} == {"Bob", "Cid"}  # same email / same phone
    assert [e["row"] for e in r["errors"]] == [6] and r["unmatched_columns"] == ["Mystery"]
    assert len(api.get("/api/leads").json()) == 1

    r = api.post("/api/import?dry_run=false", files=files).json()
    assert r["created"] == 2
    assert len(api.get("/api/leads").json()) == 3


def test_import_rejects_other_file_types(as_user):
    r = as_user("setter").post("/api/import", files={"file": ("x.exe", b"MZ", "application/octet-stream")})
    assert r.status_code == 415


def test_csv_export_escapes_formulas(as_user):
    api = as_user("manager")
    _lead(api, name="=HYPERLINK(\"http://evil\")")
    body = api.get("/api/export/leads.csv").text
    assert "'=HYPERLINK" in body
    assert _safe_cell("-1+2") == "'-1+2" and _safe_cell("Normal") == "Normal"


def test_daily_activity_upsert(as_user):
    api = as_user("setter")
    api.put("/api/daily", json={"day": "2026-11-02", "dials": 10, "conversations": 2})
    api.put("/api/daily", json={"day": "2026-11-02", "dials": 15, "conversations": 3})
    rows = api.get("/api/daily?date_from=2026-11-01&date_to=2026-11-30").json()
    assert len(rows) == 1 and rows[0]["dials"] == 15


def test_ai_off_by_default(as_user):
    api = as_user("setter")
    lead = _lead(api)
    assert api.get("/api/ai/status").json()["provider"] == "off"
    r = api.post(f"/api/leads/{lead['id']}/ai/parse-notes", json={"notes": "Prospect showed up, said too expensive."})
    assert r.status_code == 503
    insight = api.get("/api/ai/weekly-insight").json()
    assert insight["provider"] == "off" and insight["bullets"]


def test_ai_output_is_sanitized():
    from app.services.ai import sanitize_suggestion
    from app.services.settings_store import DEFAULTS

    out = sanitize_suggestion(
        {"meeting_status": "show", "offer_made": "yes", "loss_reason": "DROP TABLE", "outcome": "won",
         "summary": "x" * 5000, "sale_type": "one_call"},
        DEFAULTS,
    )
    assert out["meeting_status"] == "show" and out["offer_made"] is None
    assert out["loss_reason"] is None and len(out["summary"]) == 600


def test_my_day_uses_local_day(as_user):
    api = as_user("manager")
    lead = _lead(api)
    from datetime import UTC, datetime, timedelta

    soon = (datetime.now(UTC) + timedelta(minutes=1)).isoformat()
    api.post(f"/api/leads/{lead['id']}/meetings", json={"scheduled_for": soon})
    assert len(api.get("/api/my-day").json()["meetings_today"]) == 1
    assert api.get("/api/my-day?tz_offset=9999").status_code == 422
