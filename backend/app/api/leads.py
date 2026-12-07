from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from app.core.audit import audit
from app.core.deps import current_user, get_lead_for_user, is_privileged, require_roles, scope_leads
from app.db import get_db
from app.models import Activity, Lead, Meeting, Payment, User
from app.schemas import (
    ActivityCreate,
    LeadCreate,
    LeadDetail,
    LeadMove,
    LeadOut,
    LeadUpdate,
    MeetingCreate,
    MeetingUpdate,
    PaymentCreate,
    Reschedule,
)
from app.services import leads as lead_svc
from app.services import settings_store
from app.timeutil import day_end_exclusive, day_start, utcnow

router = APIRouter(prefix="/api", tags=["leads"])

MONEY_FIELDS = {"setter_commission_pct", "closer_commission_pct"}


def _users(db: Session) -> dict[int, User]:
    return {u.id: u for u in db.query(User).all()}


def _detail(db: Session, lead_id: int, user: User) -> dict:
    db.expire_all()
    lead = get_lead_for_user(db, lead_id, user)
    return lead_svc.serialize(lead, settings_store.get_all(db), _users(db), user, detail=True)


def _check_user_refs(db: Session, data: dict) -> None:
    for key, role in (("setter_id", "setter"), ("closer_id", "closer")):
        uid = data.get(key)
        if uid is None:
            continue
        u = db.get(User, uid)
        if not u or not u.is_active:
            raise HTTPException(422, f"{role.title()} not found")


@router.get("/leads", response_model=list[LeadOut])
def list_leads(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    status_: str | None = Query(default=None, alias="status"),
    source: str | None = None,
    rep_id: int | None = None,
    q: str | None = Query(default=None, max_length=100),
    flagged: bool = False,
    board: bool = Query(default=False, description="Open leads plus leads closed in the last 30 days"),
    date_from: date | None = None,
    date_to: date | None = None,
):
    query = scope_leads(db.query(Lead), user).options(
        selectinload(Lead.meetings), selectinload(Lead.payments)
    )
    if status_:
        query = query.filter(Lead.status == status_)
    if source:
        query = query.filter(Lead.source == source)
    if rep_id:
        query = query.filter(or_(Lead.setter_id == rep_id, Lead.closer_id == rep_id))
    if q:
        like = f"%{q.lower()}%"
        query = query.filter(
            or_(Lead.name.ilike(like), Lead.company.ilike(like), Lead.email.ilike(like), Lead.phone.ilike(like))
        )
    if date_from:
        query = query.filter(Lead.created_at >= day_start(date_from))
    if date_to:
        query = query.filter(Lead.created_at < day_end_exclusive(date_to))
    if board:
        cutoff = utcnow() - timedelta(days=30)
        query = query.filter(
            or_(
                Lead.status.notin_(("won", "lost")),
                Lead.won_at >= cutoff,
                Lead.lost_at >= cutoff,
            )
        )
    leads = query.order_by(Lead.position, Lead.created_at.desc()).limit(5000).all()
    cfg, users = settings_store.get_all(db), _users(db)
    rows = [lead_svc.serialize(ld, cfg, users, user) for ld in leads]
    if flagged:
        rows = [r for r in rows if any((r["flags"]["booking_lag"], r["flags"]["aging"], r["flags"]["deposit_unpaid"]))]
    return rows


@router.post("/leads", response_model=LeadDetail, status_code=201)
def create_lead(body: LeadCreate, request: Request, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    data = body.model_dump(exclude_unset=True)
    if not is_privileged(user) and MONEY_FIELDS & data.keys():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only managers can set commission %")
    if user.role == "setter":
        data["setter_id"] = user.id
    elif user.role == "closer":
        data["closer_id"] = user.id
    _check_user_refs(db, data)
    if data.get("status") in ("won", "lost", "deposit"):
        raise HTTPException(422, "Create the lead first, then move it")
    if not data.get("created_at"):
        data.pop("created_at", None)
    data.setdefault("custom_fields", {})

    lead = Lead(**data)
    # Commission % defaults come from the rep's profile so earnings work without extra input.
    if lead.setter_id and lead.setter_commission_pct is None:
        lead.setter_commission_pct = db.get(User, lead.setter_id).default_commission_pct
    if lead.closer_id and lead.closer_commission_pct is None:
        lead.closer_commission_pct = db.get(User, lead.closer_id).default_commission_pct
    lead.position = 0
    db.query(Lead).filter(Lead.status == lead.status).update({Lead.position: Lead.position + 1})
    db.add(lead)
    db.flush()
    db.add(Activity(lead_id=lead.id, user_id=user.id, kind="status_change", body="Lead created"))
    audit(db, "lead_create", user_id=user.id, entity="lead", entity_id=lead.id, request=request)
    db.commit()
    return _detail(db, lead.id, user)


@router.get("/leads/{lead_id}", response_model=LeadDetail)
def get_lead(lead_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _detail(db, lead_id, user)


@router.patch("/leads/{lead_id}", response_model=LeadDetail)
def update_lead(lead_id: int, body: LeadUpdate, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    lead = get_lead_for_user(db, lead_id, user)
    data = body.model_dump(exclude_unset=True)
    if not is_privileged(user) and MONEY_FIELDS & data.keys():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only managers can change commission %")
    if "name" in data and not data["name"]:
        raise HTTPException(422, "Name cannot be empty")
    if lead.status == "won" and "deal_value" in data and not data["deal_value"]:
        raise HTTPException(422, "Won leads need a deal value")
    if lead.status == "lost" and "loss_reason" in data and not data["loss_reason"]:
        raise HTTPException(422, "Lost leads need a loss reason")
    _check_user_refs(db, data)
    if "created_at" in data and data["created_at"] is None:
        data.pop("created_at")
    for k, v in data.items():
        setattr(lead, k, v)
    db.commit()
    return _detail(db, lead.id, user)


@router.post("/leads/{lead_id}/move", response_model=LeadDetail)
def move_lead(lead_id: int, body: LeadMove, user: User = Depends(current_user), db: Session = Depends(get_db)):
    lead = get_lead_for_user(db, lead_id, user)
    lead_svc.apply_move(db, lead, body, user, settings_store.get(db, "status_labels"))
    db.commit()
    return _detail(db, lead.id, user)


@router.delete("/leads/{lead_id}", status_code=204)
def delete_lead(lead_id: int, request: Request, user: User = Depends(require_roles("admin", "manager")),
                db: Session = Depends(get_db)):
    """Hard delete (also the GDPR 'erase' action): removes meetings, payments and activities too."""
    lead = get_lead_for_user(db, lead_id, user)
    audit(db, "lead_erase", user_id=user.id, entity="lead", entity_id=lead.id, request=request)
    db.delete(lead)
    db.commit()


@router.get("/leads/{lead_id}/gdpr-export")
def gdpr_export(lead_id: int, request: Request, user: User = Depends(require_roles("admin")),
                db: Session = Depends(get_db)):
    data = _detail(db, lead_id, user)
    audit(db, "lead_gdpr_export", user_id=user.id, entity="lead", entity_id=lead_id, request=request)
    db.commit()
    return data


# ------------------------------------------------------------------ meetings


@router.post("/leads/{lead_id}/meetings", response_model=LeadDetail, status_code=201)
def add_meeting(lead_id: int, body: MeetingCreate, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    lead = get_lead_for_user(db, lead_id, user)
    booked = body.booked_at or utcnow()
    if body.scheduled_for < booked - timedelta(days=1):
        raise HTTPException(422, "Meeting date is before the booking date")
    db.add(Meeting(lead_id=lead.id, booked_at=booked, scheduled_for=body.scheduled_for))
    lead_svc.touch(lead)
    db.commit()
    return _detail(db, lead.id, user)


def _meeting_for_user(db: Session, meeting_id: int, user: User) -> Meeting:
    mt = db.get(Meeting, meeting_id)
    if not mt:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Meeting not found")
    get_lead_for_user(db, mt.lead_id, user)
    return mt


@router.patch("/meetings/{meeting_id}", response_model=LeadDetail)
def update_meeting(meeting_id: int, body: MeetingUpdate, user: User = Depends(current_user),
                   db: Session = Depends(get_db)):
    mt = _meeting_for_user(db, meeting_id, user)
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(mt, k, v)
    db.commit()
    return _detail(db, mt.lead_id, user)


@router.post("/meetings/{meeting_id}/reschedule", response_model=LeadDetail)
def reschedule(meeting_id: int, body: Reschedule, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    """Close the old meeting as rescheduled and book a new one, so history is kept."""
    mt = _meeting_for_user(db, meeting_id, user)
    mt.status = "rescheduled_us" if body.by == "us" else "rescheduled_them"
    db.add(Meeting(lead_id=mt.lead_id, booked_at=utcnow(), scheduled_for=body.scheduled_for))
    db.commit()
    return _detail(db, mt.lead_id, user)


@router.delete("/meetings/{meeting_id}", response_model=LeadDetail)
def delete_meeting(meeting_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    mt = _meeting_for_user(db, meeting_id, user)
    lead_id = mt.lead_id
    db.delete(mt)
    db.commit()
    return _detail(db, lead_id, user)


# ------------------------------------------------------------------ payments


@router.post("/leads/{lead_id}/payments", response_model=LeadDetail, status_code=201)
def add_payment(lead_id: int, body: PaymentCreate, request: Request, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    lead = get_lead_for_user(db, lead_id, user)
    if body.kind == "refund" and not is_privileged(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only managers can record refunds")
    db.add(Payment(lead_id=lead.id, **body.model_dump()))
    audit(db, "payment_add", user_id=user.id, entity="lead", entity_id=lead.id,
          detail={"kind": body.kind, "amount": str(body.amount)}, request=request)
    db.commit()
    return _detail(db, lead.id, user)


@router.delete("/payments/{payment_id}", response_model=LeadDetail)
def delete_payment(payment_id: int, request: Request, user: User = Depends(require_roles("admin", "manager")),
                   db: Session = Depends(get_db)):
    p = db.get(Payment, payment_id)
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found")
    lead_id = p.lead_id
    audit(db, "payment_delete", user_id=user.id, entity="lead", entity_id=lead_id,
          detail={"kind": p.kind, "amount": str(p.amount)}, request=request)
    db.delete(p)
    db.commit()
    return _detail(db, lead_id, user)


# ------------------------------------------------------------------ activities


@router.post("/leads/{lead_id}/activities", response_model=LeadDetail, status_code=201)
def add_activity(lead_id: int, body: ActivityCreate, user: User = Depends(current_user),
                 db: Session = Depends(get_db)):
    lead = get_lead_for_user(db, lead_id, user)
    db.add(Activity(lead_id=lead.id, user_id=user.id, kind=body.kind, body=body.body))
    lead_svc.touch(lead)  # "Last Touch Date" fills itself in
    db.commit()
    return _detail(db, lead.id, user)
