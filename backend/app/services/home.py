"""Home page snapshot: everything a rep (or manager) needs at a glance when they sign in.

Modelled on the CRM home pages people already know: a performance-to-quota
summary, today's meetings, deals that need attention, key deals, recent
activity and (for managers) a leaderboard.
"""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session, selectinload

from app.core.deps import is_privileged, scope_leads
from app.models import Activity, Lead, User
from app.services import lead_calc, metrics, projection
from app.timeutil import month_bounds, utcnow

ZERO = Decimal("0")
OPEN_STATUSES = ("new", "proposal", "deposit", "follow_up", "meeting_follow_up")


def _same_period_last_month(today: date) -> tuple[date, date]:
    """Month-to-date window one month back (1st to the same day, capped at that month's end)."""
    first_this, _ = month_bounds(today)
    prev_end_of_month = first_this - timedelta(days=1)
    prev_first = prev_end_of_month.replace(day=1)
    return prev_first, min(prev_first + timedelta(days=today.day - 1), prev_end_of_month)


def _delta(now: float, before: float) -> float | None:
    return None if not before else round((now - before) / before, 4)


def snapshot(db: Session, user: User, cfg: dict, tz_offset: int = 0) -> dict:
    today = (utcnow() + timedelta(minutes=tz_offset)).date()
    m_start, m_end = month_bounds(today)
    privileged = is_privileged(user)
    rep_id = None if privileged else user.id

    # This month vs the same days last month
    mtd = metrics.Filters(m_start, today, rep_id)
    dash = metrics.dashboard(db, mtd, cfg)
    prev_from, prev_to = _same_period_last_month(today)
    prev = metrics.dashboard(db, metrics.Filters(prev_from, prev_to, rep_id), cfg)

    money, prev_money = dash["money"], prev["money"]
    s, c = dash["setters"]["total"], dash["closers"]["total"]
    ps, pc = prev["setters"]["total"], prev["closers"]["total"]

    fc = projection.forecast(db, cfg, rep_id, None, today)
    quota = money["revenue_goal"]
    most_likely = fc["scenarios"]["expected"]["revenue"]
    my_commission = next((r["amount"] for r in money["commissions"] if r["user_id"] == user.id), 0.0)

    # Open pipeline by stage
    open_leads = (
        scope_leads(db.query(Lead), user)
        .filter(Lead.status.in_(OPEN_STATUSES))
        .options(selectinload(Lead.meetings), selectinload(Lead.payments))
        .all()
    )
    stages = []
    for st in OPEN_STATUSES:
        rows = [ld for ld in open_leads if ld.status == st]
        stages.append({
            "status": st,
            "label": cfg["status_labels"].get(st, st),
            "count": len(rows),
            "amount": float(sum((ld.deal_value or ZERO for ld in rows), ZERO)),
        })
    users = {u.id: u for u in db.query(User).all()}

    def brief(ld: Lead) -> dict:
        m = lead_calc.money(ld)
        fl = lead_calc.flags(ld, m, cfg)
        mt = lead_calc.latest_meeting(ld)
        return {
            "id": ld.id,
            "name": ld.name,
            "company": ld.company,
            "status": ld.status,
            "amount": float(ld.deal_value) if ld.deal_value is not None else None,
            "closer_name": users[ld.closer_id].full_name if ld.closer_id in users else None,
            "next_meeting": mt.scheduled_for if mt and mt.status == "scheduled" else None,
            "last_contacted": ld.last_touch_at,
            "at_risk": fl.any,
            "reasons": fl.reasons,
        }

    key_deals = sorted((ld for ld in open_leads if ld.deal_value), key=lambda ld: ld.deal_value, reverse=True)[:5]

    # Recent activity on records the user can see
    visible_ids = scope_leads(db.query(Lead.id), user).subquery()
    acts = (
        db.query(Activity)
        .filter(Activity.lead_id.in_(visible_ids.select()))
        .order_by(Activity.created_at.desc())
        .limit(8)
        .all()
    )
    lead_names = {ld.id: ld.name for ld in db.query(Lead.id, Lead.name).filter(Lead.id.in_({a.lead_id for a in acts}))}

    leaderboard = None
    if privileged:
        leaderboard = {
            "closers": sorted(
                ({"user_id": r["user_id"], "name": r["name"], "revenue": r["revenue"], "deals": r["sales"],
                  "win_rate": r["close_rate"]} for r in dash["closers"]["rows"]),
                key=lambda r: -r["revenue"],
            )[:5],
            "setters": sorted(
                ({"user_id": r["user_id"], "name": r["name"], "booked": r["booked"],
                  "show_rate": r["show_up_rate"]} for r in dash["setters"]["rows"]),
                key=lambda r: -r["booked"],
            )[:5],
        }

    return {
        "user": {"id": user.id, "full_name": user.full_name, "role": user.role, "email": user.email},
        "scope": "team" if privileged else "me",
        "period": {"from": m_start.isoformat(), "to": today.isoformat(), "month_end": m_end.isoformat(),
                   "days_left": (m_end - today).days},
        "performance": {
            "closed_won": money["revenue_generated"],
            "net_revenue": money["net_revenue"],
            "quota": quota,
            "quota_attainment": money["goal_completion"],
            "most_likely": most_likely,
            "best_case": fc["scenarios"]["best"]["revenue"],
            "commit": fc["scenarios"]["worst"]["revenue"],
            "on_track": None if not quota else most_likely >= quota,
            "gap_to_quota": None if not quota else round(max(quota - money["net_revenue"], 0), 2),
        },
        "kpis": {
            "closed_won": {"value": money["revenue_generated"], "delta": _delta(money["revenue_generated"],
                                                                               prev_money["revenue_generated"])},
            "cash_collected": {"value": money["cash_collected"], "delta": _delta(money["cash_collected"],
                                                                                 prev_money["cash_collected"])},
            "deals_won": {"value": c["sales"], "delta": _delta(c["sales"], pc["sales"])},
            "win_rate": {"value": c["close_rate"], "prev": pc["close_rate"]},
            "calls_taken": {"value": c["calls_taken"], "delta": _delta(c["calls_taken"], pc["calls_taken"])},
            "avg_deal_size": {"value": c["avg_deal_size"], "prev": pc["avg_deal_size"]},
            "meetings_booked": {"value": s["booked"], "delta": _delta(s["booked"], ps["booked"])},
            "show_rate": {"value": s["show_up_rate"], "prev": ps["show_up_rate"]},
            "speed_to_lead": {"value": s["speed_to_lead_minutes"], "prev": ps["speed_to_lead_minutes"]},
            "conversation_to_booked": {"value": s["conversation_to_booked"], "prev": ps["conversation_to_booked"]},
            "commission": {"value": my_commission},
            "open_pipeline": {"value": round(sum(st["amount"] for st in stages), 2),
                              "count": sum(st["count"] for st in stages)},
            "at_risk": {"value": sum(1 for ld in open_leads if lead_calc.flags(ld, lead_calc.money(ld), cfg).any)},
        },
        "pipeline": stages,
        "key_deals": [brief(ld) for ld in key_deals],
        "recent_activity": [
            {
                "id": a.id,
                "lead_id": a.lead_id,
                "lead_name": lead_names.get(a.lead_id),
                "kind": a.kind,
                "body": (a.body or "")[:140],
                "user_name": users[a.user_id].full_name if a.user_id in users else None,
                "created_at": a.created_at,
            }
            for a in acts
        ],
        "leaderboard": leaderboard,
    }
