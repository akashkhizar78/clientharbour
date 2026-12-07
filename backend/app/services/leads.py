"""Lead serialization and status-change rules."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Activity, Lead, Payment, User
from app.schemas import LeadMove
from app.services import lead_calc
from app.timeutil import utcnow


def meeting_brief(mt) -> dict:
    return {
        "id": mt.id,
        "booked_at": mt.booked_at,
        "scheduled_for": mt.scheduled_for,
        "status": mt.status,
        "booking_lag_days": round(lead_calc.booking_lag_days(mt), 2),
    }


def serialize(lead: Lead, cfg: dict, users: dict[int, User], viewer: User, detail: bool = False) -> dict:
    m = lead_calc.money(lead)
    fl = lead_calc.flags(lead, m, cfg)
    setter_earn, closer_earn = lead_calc.earnings(lead, m, cfg["commission_base"])
    privileged = viewer.role in ("admin", "manager")
    latest = lead_calc.latest_meeting(lead)
    speed = None
    if lead.first_contact_at and lead.first_contact_at >= lead.created_at:
        speed = round((lead.first_contact_at - lead.created_at).total_seconds() / 60, 1)

    out = {
        "id": lead.id,
        "name": lead.name,
        "company": lead.company,
        "email": lead.email,
        "phone": lead.phone,
        "linkedin_url": lead.linkedin_url,
        "source": lead.source,
        "setter_id": lead.setter_id,
        "closer_id": lead.closer_id,
        "setter_name": users[lead.setter_id].full_name if lead.setter_id in users else None,
        "closer_name": users[lead.closer_id].full_name if lead.closer_id in users else None,
        "status": lead.status,
        "position": lead.position,
        "created_at": lead.created_at,
        "updated_at": lead.updated_at,
        "first_contact_at": lead.first_contact_at,
        "last_touch_at": lead.last_touch_at,
        "won_at": lead.won_at,
        "lost_at": lead.lost_at,
        "offer_made": lead.offer_made,
        "sale_type": lead.sale_type,
        "loss_reason": lead.loss_reason,
        "deal_value": float(lead.deal_value) if lead.deal_value is not None else None,
        "setter_commission_pct": _f(lead.setter_commission_pct),
        "closer_commission_pct": _f(lead.closer_commission_pct),
        "custom_fields": lead.custom_fields or {},
        "meeting": meeting_brief(latest) if latest else None,
        "meeting_count": len(lead.meetings),
        "deposits": float(m.deposits),
        "cash_collected": float(m.cash_collected),
        "refunds": float(m.refunds),
        "balance_due": float(max(lead.deal_value - m.cash_collected, Decimal(0))) if lead.deal_value else None,
        "paid_in_full_on": m.paid_in_full_on,
        "days_to_collect": m.days_to_collect,
        # Reps only see their own earnings on a shared lead.
        "setter_earnings": float(setter_earn) if privileged or viewer.id == lead.setter_id else None,
        "closer_earnings": float(closer_earn) if privileged or viewer.id == lead.closer_id else None,
        "speed_to_lead_minutes": speed,
        "flags": {
            "booking_lag": fl.booking_lag,
            "aging": fl.aging,
            "deposit_unpaid": fl.deposit_unpaid,
            "reasons": fl.reasons,
        },
    }
    if detail:
        out["meetings"] = [meeting_brief(mt) for mt in sorted(lead.meetings, key=lambda x: x.booked_at)]
        out["payments"] = [
            {"id": p.id, "kind": p.kind, "amount": float(p.amount), "paid_on": p.paid_on, "note": p.note}
            for p in lead.payments
        ]
        out["activities"] = [
            {
                "id": a.id,
                "kind": a.kind,
                "body": a.body,
                "created_at": a.created_at,
                "user_name": a.user.full_name if a.user else None,
            }
            for a in sorted(lead.activities, key=lambda a: (a.created_at, a.id), reverse=True)
        ]
    return out


def _f(v):
    return float(v) if v is not None else None


def touch(lead: Lead) -> None:
    now = utcnow()
    lead.last_touch_at = now
    if lead.first_contact_at is None:
        lead.first_contact_at = now


def apply_move(db: Session, lead: Lead, move: LeadMove, user: User, status_labels: dict[str, str]) -> None:
    """Change a lead's status, enforcing the stage rules from CLAUDE.md section 4."""
    old = lead.status
    new = move.status

    if new == "lost":
        reason = move.loss_reason or lead.loss_reason
        if not reason:
            raise HTTPException(422, "A loss reason is required to mark a lead Lost")
        lead.loss_reason = reason
    if new == "won":
        value = move.deal_value if move.deal_value is not None else lead.deal_value
        if not value or value <= 0:
            raise HTTPException(422, "A deal value is required to mark a lead Won")
        lead.deal_value = value
        if move.sale_type:
            lead.sale_type = move.sale_type
        if not lead.sale_type:
            shows = sum(1 for mt in lead.meetings if mt.status == "show")
            lead.sale_type = "one_call" if shows <= 1 else "follow_up"
        if lead.offer_made is None:
            lead.offer_made = True
    if new == "deposit":
        has_deposit = any(p.kind == "deposit" for p in lead.payments)
        if move.deposit_amount:
            db.add(
                Payment(
                    lead_id=lead.id,
                    kind="deposit",
                    amount=move.deposit_amount,
                    paid_on=move.deposit_date or date.today(),
                )
            )
        elif not has_deposit:
            raise HTTPException(422, "A deposit amount is required")
    if move.deal_value is not None and new != "won":
        lead.deal_value = move.deal_value

    now = utcnow()
    if new != old:
        lead.won_at = now if new == "won" else None
        lead.lost_at = now if new == "lost" else None
        if new != "lost":
            lead.loss_reason = None
        lead.status = new
        db.add(
            Activity(
                lead_id=lead.id,
                user_id=user.id,
                kind="status_change",
                body=f"{status_labels.get(old, old)} → {status_labels.get(new, new)}",
            )
        )

    # Reorder the target column
    if move.position is not None:
        column = (
            db.query(Lead)
            .filter(Lead.status == new, Lead.id != lead.id)
            .order_by(Lead.position, Lead.created_at.desc())
            .all()
        )
        column.insert(min(move.position, len(column)), lead)
        for i, ld in enumerate(column):
            ld.position = i
