"""End-of-month revenue and cash forecast. Formulas are in docs/METRICS.md (Forecast section)."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models import OPEN_FOLLOW_UP_STATUSES, Goal
from app.services import lead_calc, metrics
from app.timeutil import day_end_exclusive, month_bounds, utcnow

ZERO = Decimal("0")


def _rate(history_value, default, use_history: bool) -> dict:
    if use_history and history_value is not None:
        return {"value": float(history_value), "source": "history"}
    return {"value": float(default), "source": "default"}


def upfront_cash_ratio(leads, f: metrics.Filters) -> float | None:
    """Share of deal value collected within 30 days of the sale, for sales in the window."""
    deal_total, collected = ZERO, ZERO
    for ld in leads:
        if ld.status != "won" or not f.dt_in(ld.won_at) or not ld.deal_value:
            continue
        limit = ld.won_at.date() + timedelta(days=30)
        deal_total += ld.deal_value
        collected += sum((p.amount for p in ld.payments if p.kind != "refund" and p.paid_on <= limit), ZERO)
    return metrics.ratio(min(collected, deal_total), deal_total)


def forecast(
    db: Session, cfg: dict, rep_id: int | None = None, source: str | None = None, today: date | None = None
) -> dict:
    now = utcnow()
    today = today or now.date()
    m_start, m_end = month_bounds(today)

    # 1. Historical rates
    hist = metrics.Filters(
        date_from=today - timedelta(days=int(cfg["projection_history_days"])),
        date_to=today,
        rep_id=rep_id,
        source=source,
    )
    leads = metrics.load_leads(db, hist)
    s = metrics.setter_block(db, leads, hist, None)
    c = metrics.closer_block(leads, hist, None)
    resolved_calls = s["calls_taken"] + s["no_shows"] + s["cancels"]
    use_history = resolved_calls >= int(cfg["projection_min_calls"])
    fu_hist = metrics.ratio(c["follow_up_sales"], c["follow_up_sales"] + s["declines"])

    inputs = {
        "show_rate": _rate(s["show_up_rate"], cfg["default_show_rate"], use_history),
        "offer_rate": _rate(c["offer_rate"], cfg["default_offer_rate"], use_history),
        "close_on_offer_rate": _rate(c["close_rate_on_offers"], cfg["default_close_on_offer_rate"], use_history),
        "follow_up_close_rate": _rate(fu_hist, cfg["default_follow_up_close_rate"], use_history),
        "avg_deal_size": _rate(c["avg_deal_size"], cfg["default_avg_deal_size"], use_history),
        "upfront_cash_ratio": _rate(upfront_cash_ratio(leads, hist), cfg["default_upfront_cash_ratio"], use_history),
        "balance_collection_rate": _rate(
            None if not use_history else metrics.money_block(db, leads, hist, cfg, {})["deposit_to_pif_rate"],
            cfg["default_balance_collection_rate"],
            use_history,
        ),
    }

    # 2. Month to date and pipeline
    mtd = metrics.Filters(date_from=m_start, date_to=today, rep_id=rep_id, source=source)
    all_leads = metrics.load_leads(db, mtd)
    mtd_money = metrics.money_block(db, all_leads, mtd, cfg, {})

    month_end_dt = day_end_exclusive(m_end)
    meetings_left = sum(
        1
        for ld in all_leads
        for mt in ld.meetings
        if mt.status == "scheduled" and now <= mt.scheduled_for < month_end_dt
    )
    open_follow_ups = sum(1 for ld in all_leads if ld.status in OPEN_FOLLOW_UP_STATUSES)
    open_balance = ZERO
    for ld in all_leads:
        if ld.status in ("won", "deposit") and ld.deal_value:
            m = lead_calc.money(ld)
            open_balance += max(ld.deal_value - m.cash_collected, ZERO)

    # 3. Scenarios: the spread moves the conversion rates and collection rate up or down.
    spread = float(cfg["projection_spread_pct"]) / 100
    v = {k: x["value"] for k, x in inputs.items()}
    scenarios = {}
    for name, k in (("best", 1 + spread), ("expected", 1.0), ("worst", max(0.0, 1 - spread))):
        meeting_conv = min(v["show_rate"] * v["offer_rate"] * v["close_on_offer_rate"] * k, 1.0)
        new_sales = meetings_left * meeting_conv
        fu_sales = open_follow_ups * min(v["follow_up_close_rate"] * k, 1.0)
        new_revenue = (new_sales + fu_sales) * v["avg_deal_size"]
        balance_cash = float(open_balance) * min(v["balance_collection_rate"] * k, 1.0)
        revenue = mtd_money["revenue_generated"] + new_revenue
        cash = mtd_money["cash_collected"] + new_revenue * v["upfront_cash_ratio"] + balance_cash
        scenarios[name] = {
            "expected_new_sales": round(new_sales + fu_sales, 1),
            "revenue": round(revenue, 2),
            "cash": round(cash, 2),
        }

    owner = Goal.user_id.is_(None) if rep_id is None else Goal.user_id == rep_id
    goal_row = db.query(Goal).filter(Goal.month == today.strftime("%Y-%m"), owner).first()
    goal = float(goal_row.amount) if goal_row else None
    for sc in scenarios.values():
        sc["goal_completion"] = None if not goal else round(sc["revenue"] / goal, 4)

    return {
        "month": today.strftime("%Y-%m"),
        "days_left": (m_end - today).days,
        "uses_history": use_history,
        "history_calls": resolved_calls,
        "min_calls_for_history": int(cfg["projection_min_calls"]),
        "inputs": inputs,
        "pipeline": {
            "meetings_scheduled_rest_of_month": meetings_left,
            "open_follow_ups": open_follow_ups,
            "open_balance": round(float(open_balance), 2),
        },
        "month_to_date": {
            "revenue": mtd_money["revenue_generated"],
            "cash": mtd_money["cash_collected"],
        },
        "goal": goal,
        "scenarios": scenarios,
    }
