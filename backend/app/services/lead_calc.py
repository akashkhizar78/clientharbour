"""Per-lead derived values. Everything here is calculated, never stored."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

from app.models import Lead, Meeting
from app.timeutil import utcnow

ZERO = Decimal("0")


@dataclass
class LeadMoney:
    deposits: Decimal = ZERO
    cash_collected: Decimal = ZERO  # deposits + payments
    refunds: Decimal = ZERO
    first_deposit_on: date | None = None
    first_payment_on: date | None = None
    paid_in_full_on: date | None = None

    @property
    def days_to_collect(self) -> int | None:
        if self.paid_in_full_on and self.first_payment_on:
            return (self.paid_in_full_on - self.first_payment_on).days
        return None

    @property
    def has_deposit(self) -> bool:
        return self.first_deposit_on is not None


@dataclass
class LeadFlags:
    booking_lag: bool = False
    aging: bool = False
    deposit_unpaid: bool = False
    reasons: list[str] = field(default_factory=list)

    @property
    def any(self) -> bool:
        return self.booking_lag or self.aging or self.deposit_unpaid


def money(lead: Lead) -> LeadMoney:
    m = LeadMoney()
    running = ZERO
    deal_value = lead.deal_value or ZERO
    for p in sorted(lead.payments, key=lambda x: (x.paid_on, x.id or 0)):
        amount = p.amount or ZERO
        if p.kind == "refund":
            m.refunds += amount
            continue
        if p.kind == "deposit":
            m.deposits += amount
            m.first_deposit_on = m.first_deposit_on or p.paid_on
        m.cash_collected += amount
        m.first_payment_on = m.first_payment_on or p.paid_on
        running += amount
        if deal_value > 0 and m.paid_in_full_on is None and running >= deal_value:
            m.paid_in_full_on = p.paid_on
    return m


def latest_meeting(lead: Lead) -> Meeting | None:
    if not lead.meetings:
        return None
    return max(lead.meetings, key=lambda mt: (mt.booked_at, mt.id or 0))


def booking_lag_days(meeting: Meeting) -> float:
    return (meeting.scheduled_for - meeting.booked_at).total_seconds() / 86400


def earnings(lead: Lead, m: LeadMoney, commission_base: str) -> tuple[Decimal, Decimal]:
    """(setter_earnings, closer_earnings) = (base minus refunds) x commission %."""
    if commission_base == "deal_value":
        base = (lead.deal_value or ZERO) if lead.status == "won" else ZERO
    else:
        base = m.cash_collected
    net = max(base - m.refunds, ZERO)
    setter = net * (lead.setter_commission_pct or ZERO) / 100
    closer = net * (lead.closer_commission_pct or ZERO) / 100
    return setter.quantize(Decimal("0.01")), closer.quantize(Decimal("0.01"))


def flags(lead: Lead, m: LeadMoney, cfg: dict, now: datetime | None = None) -> LeadFlags:
    now = now or utcnow()
    f = LeadFlags()
    mt = latest_meeting(lead)
    if mt and mt.status == "scheduled" and booking_lag_days(mt) > cfg["booking_lag_days"]:
        f.booking_lag = True
        f.reasons.append(f"Booking lag over {cfg['booking_lag_days']} days")
    if lead.status == "follow_up":
        last = lead.last_touch_at or lead.created_at
        if (now - last).days >= cfg["aging_days"]:
            f.aging = True
            f.reasons.append(f"Not contacted in {cfg['aging_days']}+ days")
    if m.has_deposit and m.paid_in_full_on is None and lead.status != "lost":
        if (now.date() - m.first_deposit_on).days >= cfg["deposit_unpaid_days"]:
            f.deposit_unpaid = True
            f.reasons.append(f"Deposit unpaid {cfg['deposit_unpaid_days']}+ days")
    return f
