"""Hand-checked numbers for every dashboard formula. See docs/METRICS.md."""

from datetime import date, datetime
from decimal import Decimal

import pytest

from app.models import Goal, Lead, Meeting, Payment, SetterDaily
from app.services import metrics, projection, settings_store


def dt(s: str) -> datetime:
    return datetime.fromisoformat(s)


@pytest.fixture
def november(db, team):
    s, c = team["setter"].id, team["closer"].id

    def lead(name, created, contact=None, status="new", **kw):
        ld = Lead(name=name, setter_id=s, closer_id=c, created_at=dt(created), status=status,
                  first_contact_at=dt(contact) if contact else None, setter_commission_pct=Decimal(5),
                  closer_commission_pct=Decimal(10), custom_fields={}, **kw)
        db.add(ld)
        db.flush()
        return ld

    def meeting(ld, booked, when, status):
        db.add(Meeting(lead_id=ld.id, booked_at=dt(booked), scheduled_for=dt(when), status=status))

    def pay(ld, kind, amount, day):
        db.add(Payment(lead_id=ld.id, kind=kind, amount=Decimal(amount), paid_on=date.fromisoformat(day)))

    a = lead("A", "2026-11-02 10:00", "2026-11-02 10:30", "won", offer_made=True, won_at=dt("2026-11-04 13:00"),
             deal_value=Decimal(3000), sale_type="one_call")
    meeting(a, "2026-11-02 12:00", "2026-11-04 12:00", "show")
    pay(a, "deposit", 1000, "2026-11-04")
    pay(a, "payment", 2000, "2026-11-14")

    b = lead("B", "2026-11-03 09:00", "2026-11-03 10:00", "follow_up")
    meeting(b, "2026-11-03 12:00", "2026-11-09 12:00", "no_show")

    cc = lead("C", "2026-11-05 09:00", "2026-11-05 10:30", "lost", offer_made=True, loss_reason="Price",
              lost_at=dt("2026-11-08 10:00"))
    meeting(cc, "2026-11-05 13:00", "2026-11-07 13:00", "show")

    lead("D", "2026-11-06 09:00")  # never contacted

    e = lead("E", "2026-10-20 09:00", "2026-10-20 09:05", "lost", loss_reason="Not Qualified",
             lost_at=dt("2026-11-02 10:00"))
    meeting(e, "2026-11-01 09:00", "2026-11-02 09:00", "dq")

    f = lead("F", "2026-11-10 09:00", "2026-11-10 09:00", "follow_up")
    meeting(f, "2026-11-10 10:00", "2026-11-12 10:00", "cancelled")

    g = lead("G", "2026-11-11 09:00", "2026-11-11 11:00", "won", offer_made=True, won_at=dt("2026-11-20 10:00"),
             deal_value=Decimal(2000), sale_type="follow_up")
    meeting(g, "2026-11-11 10:00", "2026-11-13 10:00", "show")
    pay(g, "deposit", 500, "2026-11-20")
    pay(g, "refund", 200, "2026-11-25")

    db.add(SetterDaily(user_id=s, day=date(2026, 11, 2), dials=100, conversations=20))
    db.add(SetterDaily(user_id=s, day=date(2026, 11, 15), dials=50, conversations=10))
    db.add(SetterDaily(user_id=s, day=date(2026, 12, 1), dials=999, conversations=999))  # outside range
    db.add(Goal(month="2026-11", amount=Decimal(10000)))
    db.commit()
    return team


def test_dashboard_numbers(db, november):
    cfg = settings_store.get_all(db)
    d = metrics.dashboard(db, metrics.Filters(date(2026, 11, 1), date(2026, 11, 30)), cfg)

    s = d["setters"]["total"]
    assert (s["dials"], s["conversations"], s["booked"]) == (150, 30, 6)
    assert s["conversation_to_booked"] == 0.2
    assert s["speed_to_lead_minutes"] == 60.0  # (30 + 60 + 90 + 0 + 120) / 5
    assert s["booking_lag_days"] == 2.5  # (2 + 6 + 2 + 1 + 2 + 2) / 6
    assert (s["calls_scheduled"], s["calls_taken"], s["no_shows"], s["cancels"]) == (6, 3, 1, 1)
    assert s["show_up_rate"] == 0.6  # 3 / (3 + 1 + 1)
    assert s["declines"] == 1
    assert s["dq_rate"] == round(1 / 6, 4)

    c = d["closers"]["total"]
    assert (c["calls_taken"], c["offers_made"], c["sales"]) == (3, 3, 2)
    assert c["offer_rate"] == 1.0
    assert c["close_rate"] == c["close_rate_on_offers"] == round(2 / 3, 4)
    assert (c["one_call_sales"], c["follow_up_sales"]) == (1, 1)
    assert c["revenue"] == 5000 and c["avg_deal_size"] == 2500 and c["revenue_per_call"] == 1666.67
    assert d["closers"]["follow_up_aging"] == 2  # B and F, untouched for 7+ days

    m = d["money"]
    assert (m["deposits_count"], m["deposits_total"]) == (2, 1500)
    assert m["cash_collected"] == 3500
    assert m["refunds_total"] == 200 and m["net_revenue"] == 4800
    assert m["deposit_to_pif_rate"] == 0.5
    assert m["avg_days_to_collect"] == 10.0
    assert m["revenue_goal"] == 10000 and m["goal_completion"] == 0.48
    comm = {r["name"]: r["amount"] for r in m["commissions"]}
    assert comm == {"Setter": 165.0, "Closer": 330.0}  # (3000 + 500 - 200) x 5% / 10%

    assert {r["reason"]: r["count"] for r in d["loss_reasons"]} == {"Price": 1, "Not Qualified": 1}


def test_goal_hidden_when_range_has_month_without_goal(db, november):
    cfg = settings_store.get_all(db)
    d = metrics.dashboard(db, metrics.Filters(date(2026, 10, 1), date(2026, 11, 30)), cfg)
    assert d["money"]["goal_completion"] is None


def test_zero_division_is_none(db, team):
    cfg = settings_store.get_all(db)
    d = metrics.dashboard(db, metrics.Filters(date(2026, 1, 1), date(2026, 1, 31)), cfg)
    assert d["setters"]["total"]["show_up_rate"] is None
    assert d["closers"]["total"]["close_rate"] is None


def test_source_filter(db, november):
    cfg = settings_store.get_all(db)
    d = metrics.dashboard(db, metrics.Filters(date(2026, 11, 1), date(2026, 11, 30), source="Nope"), cfg)
    assert d["closers"]["total"]["sales"] == 0


def test_forecast_uses_defaults_without_enough_history(db, november):
    cfg = settings_store.get_all(db)
    f = projection.forecast(db, cfg, today=date(2026, 11, 20))
    assert f["uses_history"] is False and f["history_calls"] == 5
    assert f["month_to_date"] == {"revenue": 5000.0, "cash": 3500.0}
    assert f["pipeline"]["open_follow_ups"] == 2
    assert f["pipeline"]["open_balance"] == 1500.0
    exp = f["scenarios"]["expected"]
    # 2 open follow-ups x 20% x 3000 avg deal = 1200 new revenue
    assert exp["revenue"] == 6200.0
    # 3500 + 1200 x 50% upfront + 1500 open balance x 30% collected
    assert exp["cash"] == 4550.0
    assert f["scenarios"]["best"]["revenue"] > exp["revenue"] > f["scenarios"]["worst"]["revenue"]
    assert exp["goal_completion"] == 0.62
