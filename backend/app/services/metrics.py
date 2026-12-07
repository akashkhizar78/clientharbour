"""Dashboard metrics. Every formula here is documented in docs/METRICS.md.

Leads are loaded with their meetings and payments and aggregated in Python.
That keeps the formulas readable and identical on PostgreSQL and SQLite, and
is fast enough for the tens of thousands of leads a small team produces.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session, selectinload

from app.models import Goal, Lead, SetterDaily, User
from app.services import lead_calc
from app.timeutil import day_end_exclusive, day_start, utcnow

ZERO = Decimal("0")


@dataclass
class Filters:
    date_from: date
    date_to: date
    rep_id: int | None = None
    source: str | None = None

    def dt_in(self, value: datetime | None) -> bool:
        return value is not None and day_start(self.date_from) <= value < day_end_exclusive(self.date_to)

    def d_in(self, value: date | None) -> bool:
        return value is not None and self.date_from <= value <= self.date_to


def ratio(num: float | Decimal, den: float | Decimal) -> float | None:
    """Safe division. Returns None (shown as n/a) instead of a misleading 0%."""
    return None if not den else round(float(num) / float(den), 4)


def avg(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 2) if values else None


def money(value: Decimal) -> float:
    return float(value.quantize(Decimal("0.01")))


def load_leads(db: Session, f: Filters) -> list[Lead]:
    q = db.query(Lead).options(selectinload(Lead.meetings), selectinload(Lead.payments))
    if f.source:
        q = q.filter(Lead.source == f.source)
    if f.rep_id:
        q = q.filter((Lead.setter_id == f.rep_id) | (Lead.closer_id == f.rep_id))
    return q.all()


# ---------------------------------------------------------------- setters


def setter_block(db: Session, leads: list[Lead], f: Filters, setter_id: int | None) -> dict:
    mine = [ld for ld in leads if setter_id is None or ld.setter_id == setter_id]

    daily_q = db.query(SetterDaily).filter(SetterDaily.day >= f.date_from, SetterDaily.day <= f.date_to)
    if setter_id is not None:
        daily_q = daily_q.filter(SetterDaily.user_id == setter_id)
    elif f.rep_id:
        daily_q = daily_q.filter(SetterDaily.user_id == f.rep_id)
    daily = daily_q.all()
    dials = sum(d.dials for d in daily)
    conversations = sum(d.conversations for d in daily)

    meetings = [(ld, mt) for ld in mine for mt in ld.meetings]
    set_in_range = [mt for _, mt in meetings if f.dt_in(mt.booked_at)]
    booked_leads = {ld.id for ld, mt in meetings if f.dt_in(mt.booked_at)}
    scheduled = [mt for _, mt in meetings if f.dt_in(mt.scheduled_for)]
    status_count = Counter(mt.status for mt in scheduled)

    speed = [
        (ld.first_contact_at - ld.created_at).total_seconds() / 60
        for ld in mine
        if f.dt_in(ld.created_at) and ld.first_contact_at and ld.first_contact_at >= ld.created_at
    ]
    lag = [lead_calc.booking_lag_days(mt) for mt in set_in_range]
    declines = sum(1 for ld in mine if ld.status == "lost" and ld.offer_made and f.dt_in(ld.lost_at))
    shows, no_shows, cancels = status_count["show"], status_count["no_show"], status_count["cancelled"]
    dq_set = sum(1 for mt in set_in_range if mt.status == "dq")

    return {
        "dials": dials,
        "conversations": conversations,
        "booked": len(booked_leads),
        "conversation_to_booked": ratio(len(booked_leads), conversations),
        "speed_to_lead_minutes": avg(speed),
        "booking_lag_days": avg(lag),
        "meetings_set": len(set_in_range),
        "calls_scheduled": len(scheduled),
        "calls_taken": shows,
        "declines": declines,
        "cancels": cancels,
        "no_shows": no_shows,
        "rescheduled": status_count["rescheduled_us"] + status_count["rescheduled_them"],
        "show_up_rate": ratio(shows, shows + no_shows + cancels),
        "dq": dq_set,
        "dq_rate": ratio(dq_set, len(set_in_range)),
    }


# ---------------------------------------------------------------- closers


def closer_block(leads: list[Lead], f: Filters, closer_id: int | None) -> dict:
    mine = [ld for ld in leads if closer_id is None or ld.closer_id == closer_id]
    calls_taken = 0
    offered = set()
    for ld in mine:
        shows = [mt for mt in ld.meetings if mt.status == "show" and f.dt_in(mt.scheduled_for)]
        calls_taken += len(shows)
        if shows and ld.offer_made:
            offered.add(ld.id)
    sales = [ld for ld in mine if ld.status == "won" and f.dt_in(ld.won_at)]
    revenue = sum((ld.deal_value or ZERO for ld in sales), ZERO)
    return {
        "calls_taken": calls_taken,
        "offers_made": len(offered),
        "offer_rate": ratio(len(offered), calls_taken),
        "sales": len(sales),
        "close_rate": ratio(len(sales), calls_taken),
        "close_rate_on_offers": ratio(len(sales), len(offered)),
        "one_call_sales": sum(1 for ld in sales if ld.sale_type == "one_call"),
        "follow_up_sales": sum(1 for ld in sales if ld.sale_type == "follow_up"),
        "revenue": money(revenue),
        "avg_deal_size": None if not sales else money(revenue / len(sales)),
        "revenue_per_call": None if not calls_taken else money(revenue / calls_taken),
    }


# ---------------------------------------------------------------- money


def range_commission(ld: Lead, f: Filters, base: str) -> Decimal:
    """Commission base earned inside the range, net of refunds inside the range (can be negative)."""
    refunds = sum((p.amount for p in ld.payments if p.kind == "refund" and f.d_in(p.paid_on)), ZERO)
    if base == "deal_value":
        earned = (ld.deal_value or ZERO) if ld.status == "won" and f.dt_in(ld.won_at) else ZERO
    else:
        earned = sum((p.amount for p in ld.payments if p.kind != "refund" and f.d_in(p.paid_on)), ZERO)
    return earned - refunds


def goal_for_range(db: Session, f: Filters, user_id: int | None = None) -> Decimal | None:
    """Quota for the range: the team quota, or a rep's own quota when user_id is given."""
    months = set()
    d = f.date_from.replace(day=1)
    while d <= f.date_to:
        months.add(d.strftime("%Y-%m"))
        d = (d + timedelta(days=32)).replace(day=1)
    owner = Goal.user_id.is_(None) if user_id is None else Goal.user_id == user_id
    goals = db.query(Goal).filter(Goal.month.in_(months), owner).all()
    # Only compare against a goal when every month in the range has one; otherwise the % would mislead.
    if not goals or len(goals) < len(months):
        return None
    return sum((g.amount for g in goals), ZERO)


def money_block(db: Session, leads: list[Lead], f: Filters, cfg: dict, users: dict[int, User]) -> dict:
    deposits_count, deposits_sum, cash, refunds = 0, ZERO, ZERO, ZERO
    deposit_leads, pif_in_deposit_cohort, days_to_collect = 0, 0, []
    for ld in leads:
        for p in ld.payments:
            if not f.d_in(p.paid_on):
                continue
            if p.kind == "refund":
                refunds += p.amount
            else:
                cash += p.amount
                if p.kind == "deposit":
                    deposits_count += 1
                    deposits_sum += p.amount
        m = lead_calc.money(ld)
        if f.d_in(m.first_deposit_on):
            deposit_leads += 1
            if m.paid_in_full_on:
                pif_in_deposit_cohort += 1
        if f.d_in(m.paid_in_full_on) and m.days_to_collect is not None:
            days_to_collect.append(m.days_to_collect)

    sales = [ld for ld in leads if ld.status == "won" and f.dt_in(ld.won_at)]
    revenue = sum((ld.deal_value or ZERO for ld in sales), ZERO)
    net = revenue - refunds
    goal = goal_for_range(db, f, f.rep_id)

    commissions: dict[int, Decimal] = defaultdict(lambda: ZERO)
    base = cfg["commission_base"]
    for ld in leads:
        amount = range_commission(ld, f, base)
        if not amount:
            continue
        if ld.setter_id and ld.setter_commission_pct:
            commissions[ld.setter_id] += amount * ld.setter_commission_pct / 100
        if ld.closer_id and ld.closer_commission_pct:
            commissions[ld.closer_id] += amount * ld.closer_commission_pct / 100

    return {
        "deposits_count": deposits_count,
        "deposits_total": money(deposits_sum),
        "total_sales": len(sales),
        "revenue_generated": money(revenue),
        "cash_collected": money(cash),
        "deposit_to_pif_rate": ratio(pif_in_deposit_cohort, deposit_leads),
        "avg_days_to_collect": avg([float(x) for x in days_to_collect]),
        "refunds_total": money(refunds),
        "net_revenue": money(net),
        "revenue_goal": None if goal is None else money(goal),
        "goal_completion": None if goal is None else ratio(net, goal),
        "commissions": sorted(
            (
                {
                    "user_id": uid,
                    "name": users[uid].full_name if uid in users else "Unknown",
                    "amount": money(val),
                }
                for uid, val in commissions.items()
            ),
            key=lambda r: -r["amount"],
        ),
    }


# ---------------------------------------------------------------- extras


def loss_reasons(leads: list[Lead], f: Filters) -> list[dict]:
    c = Counter(ld.loss_reason or "Not set" for ld in leads if ld.status == "lost" and f.dt_in(ld.lost_at))
    return [{"reason": r, "count": n} for r, n in c.most_common()]


def trend(leads: list[Lead], f: Filters) -> list[dict]:
    """Revenue (sales) and cash collected per day, or per month for ranges over 62 days."""
    monthly = (f.date_to - f.date_from).days > 62

    def bucket(d: date) -> str:
        return d.strftime("%Y-%m") if monthly else d.isoformat()

    rev: dict[str, Decimal] = defaultdict(lambda: ZERO)
    cash: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for ld in leads:
        if ld.status == "won" and f.dt_in(ld.won_at):
            rev[bucket(ld.won_at.date())] += ld.deal_value or ZERO
        for p in ld.payments:
            if p.kind != "refund" and f.d_in(p.paid_on):
                cash[bucket(p.paid_on)] += p.amount
    keys: list[str] = []
    d = f.date_from
    while d <= f.date_to:
        k = bucket(d)
        if not keys or keys[-1] != k:
            keys.append(k)
        d += timedelta(days=1)
    return [{"period": k, "revenue": money(rev[k]), "cash": money(cash[k])} for k in keys]


def dashboard(db: Session, f: Filters, cfg: dict) -> dict:
    leads = load_leads(db, f)
    users = {u.id: u for u in db.query(User).all()}

    setter_ids = sorted({ld.setter_id for ld in leads if ld.setter_id} | {
        u.id for u in users.values() if u.role == "setter" and u.is_active and (not f.rep_id or u.id == f.rep_id)
    })
    closer_ids = sorted({ld.closer_id for ld in leads if ld.closer_id} | {
        u.id for u in users.values() if u.role == "closer" and u.is_active and (not f.rep_id or u.id == f.rep_id)
    })
    if f.rep_id:
        setter_ids = [i for i in setter_ids if i == f.rep_id]
        closer_ids = [i for i in closer_ids if i == f.rep_id]

    # Current leak snapshot (not limited to the date range)
    now = utcnow()
    leaks = {"booking_lag": 0, "aging": 0, "deposit_unpaid": 0}
    for ld in leads:
        fl = lead_calc.flags(ld, lead_calc.money(ld), cfg, now)
        leaks["booking_lag"] += fl.booking_lag
        leaks["aging"] += fl.aging
        leaks["deposit_unpaid"] += fl.deposit_unpaid
    aging = leaks["aging"]

    def name(uid: int) -> str:
        return users[uid].full_name if uid in users else "Unknown"

    return {
        "filters": {
            "date_from": f.date_from.isoformat(),
            "date_to": f.date_to.isoformat(),
            "rep_id": f.rep_id,
            "source": f.source,
        },
        "setters": {
            "total": setter_block(db, leads, f, None),
            "rows": [{"user_id": i, "name": name(i), **setter_block(db, leads, f, i)} for i in setter_ids],
        },
        "closers": {
            "total": closer_block(leads, f, None),
            "rows": [{"user_id": i, "name": name(i), **closer_block(leads, f, i)} for i in closer_ids],
            "follow_up_aging": aging,
        },
        "loss_reasons": loss_reasons(leads, f),
        "money": money_block(db, leads, f, cfg, users),
        "trend": trend(leads, f),
        "leaks": leaks,
    }
