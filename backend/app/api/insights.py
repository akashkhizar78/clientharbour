"""Dashboard, forecast, My Day, setter daily input, goals and AI endpoints."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, selectinload

from app.core.audit import audit
from app.core.deps import current_user, get_lead_for_user, is_privileged, require_roles, scope_leads
from app.db import get_db
from app.models import Goal, Lead, SetterDaily, User
from app.schemas import DailyIn, DailyOut, GoalIn, NotesIn
from app.services import ai, metrics, projection, settings_store
from app.services import home as home_svc
from app.services import leads as lead_svc
from app.timeutil import day_end_exclusive, day_start, month_bounds, utcnow

router = APIRouter(prefix="/api", tags=["insights"])


def _effective_rep(user: User, rep_id: int | None) -> int | None:
    """Reps always see their own numbers only."""
    return rep_id if is_privileged(user) else user.id


@router.get("/dashboard")
def dashboard(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    date_from: date | None = None,
    date_to: date | None = None,
    rep_id: int | None = None,
    source: str | None = Query(default=None, max_length=80),
):
    today = utcnow().date()
    start, _ = month_bounds(today)
    f = metrics.Filters(
        date_from=date_from or start,
        date_to=date_to or today,
        rep_id=_effective_rep(user, rep_id),
        source=source,
    )
    if f.date_to < f.date_from:
        raise HTTPException(422, "date_to is before date_from")
    if (f.date_to - f.date_from).days > 3 * 366:
        raise HTTPException(422, "Range is limited to 3 years")
    data = metrics.dashboard(db, f, settings_store.get_all(db))
    if not is_privileged(user):
        data["money"]["commissions"] = [c for c in data["money"]["commissions"] if c["user_id"] == user.id]
    return data


@router.get("/forecast")
def forecast(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    rep_id: int | None = None,
    source: str | None = Query(default=None, max_length=80),
):
    return projection.forecast(db, settings_store.get_all(db), _effective_rep(user, rep_id), source)


@router.get("/my-day")
def my_day(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    tz_offset: int = Query(default=0, ge=-14 * 60, le=14 * 60, description="Minutes to add to UTC for local time"),
):
    """Today's meetings, follow-ups due and red flags for the signed-in rep (everything for managers)."""
    cfg = settings_store.get_all(db)
    users = {u.id: u for u in db.query(User).all()}
    leads = (
        scope_leads(db.query(Lead), user)
        .filter(Lead.status.notin_(("lost",)))
        .options(selectinload(Lead.meetings), selectinload(Lead.payments))
        .all()
    )
    # "Today" is the rep's local day, converted back to UTC for the comparison.
    shift = timedelta(minutes=tz_offset)
    local_today = (utcnow() + shift).date()
    start, end = day_start(local_today) - shift, day_end_exclusive(local_today) - shift
    meetings, follow_ups, flagged = [], [], []
    for ld in leads:
        row = None

        def ser(ld=ld):
            nonlocal row
            row = row or lead_svc.serialize(ld, cfg, users, user)
            return row

        for mt in ld.meetings:
            if mt.status == "scheduled" and start <= mt.scheduled_for < end:
                meetings.append({"meeting": lead_svc.meeting_brief(mt), "lead": ser()})
        if ld.status in ("follow_up", "meeting_follow_up", "proposal"):
            last = ld.last_touch_at or ld.created_at
            if (utcnow() - last).days >= 2:
                follow_ups.append(ser())
        r = ser()
        if any((r["flags"]["booking_lag"], r["flags"]["aging"], r["flags"]["deposit_unpaid"])):
            flagged.append(r)
    meetings.sort(key=lambda x: x["meeting"]["scheduled_for"])
    follow_ups.sort(key=lambda r: r["last_touch_at"] or r["created_at"])
    new_leads = [
        lead_svc.serialize(ld, cfg, users, user)
        for ld in leads
        if ld.status == "new" and ld.first_contact_at is None
    ]
    new_leads.sort(key=lambda r: r["created_at"])
    return {"meetings_today": meetings, "follow_ups_due": follow_ups[:50], "flagged": flagged,
            "uncontacted": new_leads[:50]}


# ------------------------------------------------------------------ setter daily input


@router.get("/daily", response_model=list[DailyOut])
def list_daily(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    date_from: date | None = None,
    date_to: date | None = None,
):
    today = utcnow().date()
    q = db.query(SetterDaily).filter(
        SetterDaily.day >= (date_from or today - timedelta(days=13)), SetterDaily.day <= (date_to or today)
    )
    if not is_privileged(user):
        q = q.filter(SetterDaily.user_id == user.id)
    return q.order_by(SetterDaily.day.desc()).all()


@router.put("/daily", response_model=DailyOut)
def upsert_daily(body: DailyIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    target = body.user_id or user.id
    if target != user.id and not is_privileged(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only log your own activity")
    if body.day > utcnow().date() + timedelta(days=1):
        raise HTTPException(422, "Cannot log activity in the future")
    row = db.query(SetterDaily).filter(SetterDaily.user_id == target, SetterDaily.day == body.day).first()
    if row is None:
        row = SetterDaily(user_id=target, day=body.day)
        db.add(row)
    row.dials, row.conversations = body.dials, body.conversations
    db.commit()
    return row


# ------------------------------------------------------------------ goals


@router.get("/goals")
def list_goals(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Team quotas for everyone; rep quotas for managers, or a rep's own."""
    q = db.query(Goal)
    if not is_privileged(user):
        q = q.filter((Goal.user_id.is_(None)) | (Goal.user_id == user.id))
    names = {u.id: u.full_name for u in db.query(User).all()}
    return [
        {"month": g.month, "amount": float(g.amount), "user_id": g.user_id, "user_name": names.get(g.user_id)}
        for g in q.order_by(Goal.month.desc(), Goal.user_id)
    ]


@router.put("/goals")
def set_goal(body: GoalIn, request: Request, user: User = Depends(require_roles("admin", "manager")),
             db: Session = Depends(get_db)):
    if body.user_id is not None:
        rep = db.get(User, body.user_id)
        if not rep or rep.role not in ("setter", "closer"):
            raise HTTPException(422, "Quotas can be set for setters and closers")
    owner = Goal.user_id.is_(None) if body.user_id is None else Goal.user_id == body.user_id
    g = db.query(Goal).filter(Goal.month == body.month, owner).first()
    if g is None:
        g = Goal(month=body.month, amount=body.amount, user_id=body.user_id)
        db.add(g)
    else:
        g.amount = body.amount
    audit(db, "quota_set", user_id=user.id,
          detail={"month": body.month, "amount": str(body.amount), "rep_id": body.user_id}, request=request)
    db.commit()
    return {"month": g.month, "amount": float(g.amount), "user_id": g.user_id}


@router.delete("/goals", status_code=204)
def delete_goal(request: Request, month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), user_id: int | None = None,
                user: User = Depends(require_roles("admin", "manager")), db: Session = Depends(get_db)):
    owner = Goal.user_id.is_(None) if user_id is None else Goal.user_id == user_id
    db.query(Goal).filter(Goal.month == month, owner).delete()
    audit(db, "quota_delete", user_id=user.id, detail={"month": month, "rep_id": user_id}, request=request)
    db.commit()


@router.get("/home")
def home(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    tz_offset: int = Query(default=0, ge=-14 * 60, le=14 * 60),
):
    """Profile snapshot for the Home page: quota, forecast, KPIs, pipeline, key deals, recent activity."""
    return home_svc.snapshot(db, user, settings_store.get_all(db), tz_offset)


# ------------------------------------------------------------------ AI


@router.get("/ai/status")
def ai_status(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return ai.provider_info(settings_store.get_all(db))


@router.post("/leads/{lead_id}/ai/parse-notes")
def parse_notes(lead_id: int, body: NotesIn, request: Request, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    get_lead_for_user(db, lead_id, user)
    cfg = settings_store.get_all(db)
    try:
        suggestion = ai.parse_notes(cfg, body.notes)
    except ai.AIUnavailable as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from None
    audit(db, "ai_parse_notes", user_id=user.id, entity="lead", entity_id=lead_id,
          detail={"provider": ai.provider(cfg)}, request=request)
    db.commit()
    return suggestion


@router.get("/ai/weekly-insight")
def weekly_insight(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    rep_id: int | None = None,
    source: str | None = Query(default=None, max_length=80),
):
    cfg = settings_store.get_all(db)
    return ai.weekly_insight(db, cfg, _effective_rep(user, rep_id), source)
