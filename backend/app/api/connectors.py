"""Connectors: connect a mailbox (Gmail or SMTP) and send email to leads."""

from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.api.leads import _detail
from app.core.audit import audit
from app.core.deps import current_user, get_lead_for_user
from app.core.ratelimit import SlidingWindowLimiter
from app.core.security import SESSION_COOKIE, find_session
from app.db import get_db
from app.models import Activity, User
from app.schemas import EmailSend, LeadDetail, SmtpIn
from app.services import leads as lead_svc
from app.services import mail

router = APIRouter(prefix="/api", tags=["connectors"])

# Keeps a compromised account from turning into a spam cannon.
send_limiter = SlidingWindowLimiter(max_hits=100, window_seconds=3600)


@router.get("/connectors")
def connectors(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return mail.status(db, user)


@router.post("/connectors/gmail/start")
def gmail_start(request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        url = mail.gmail_start(db, user)
    except mail.MailError as e:
        raise HTTPException(400, str(e)) from None
    return {"url": url}


@router.get("/connectors/gmail/callback", include_in_schema=False)
def gmail_callback(
    request: Request,
    code: str | None = Query(default=None, max_length=2048),
    state: str | None = Query(default=None, max_length=256),
    error: str | None = Query(default=None, max_length=200),
    db: Session = Depends(get_db),
):
    """Google sends the browser back here. A plain GET, so we check the session cookie ourselves."""
    sess = find_session(db, request.cookies.get(SESSION_COOKIE))
    if sess is None:
        return RedirectResponse("/login", status_code=303)
    if error or not code or not state:
        return RedirectResponse("/connectors?error=cancelled", status_code=303)
    try:
        acct = mail.gmail_callback(db, sess.user, code, state)
    except mail.MailError as e:
        db.rollback()
        return RedirectResponse(f"/connectors?error={quote(str(e))}", status_code=303)
    audit(db, "connector_connect", user_id=sess.user_id, detail={"provider": "gmail", "email": acct.email},
          request=request)
    db.commit()
    return RedirectResponse("/connectors?connected=gmail", status_code=303)


@router.post("/connectors/smtp")
def smtp_connect(body: SmtpIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        acct = mail.smtp_connect_account(db, user, body)
    except mail.MailError as e:
        raise HTTPException(400, str(e)) from None
    audit(db, "connector_connect", user_id=user.id, detail={"provider": "smtp", "host": body.host}, request=request)
    db.commit()
    return mail.status(db, user) | {"connected": acct.email}


@router.delete("/connectors/email", status_code=204)
def disconnect(request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    mail.disconnect(db, user)
    audit(db, "connector_disconnect", user_id=user.id, request=request)
    db.commit()


@router.post("/connectors/email/test")
def send_test(request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        acct = mail.send(db, user, user.email, "ClientHarbour test email",
                         "Your email connection works. Emails you send to leads from ClientHarbour go out from "
                         "this address and are logged on the lead's timeline.")
    except mail.MailError as e:
        raise HTTPException(400, str(e)) from None
    db.commit()
    return {"sent_to": user.email, "from": acct.email}


@router.post("/leads/{lead_id}/email", response_model=LeadDetail)
def email_lead(lead_id: int, body: EmailSend, request: Request, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    lead = get_lead_for_user(db, lead_id, user)
    if not lead.email:
        raise HTTPException(422, "This lead has no email address")
    key = f"user:{user.id}"
    if send_limiter.is_blocked(key):
        raise HTTPException(429, "Sending limit reached (100 emails an hour). Try again later.")
    try:
        acct = mail.send(db, user, lead.email, body.subject, body.body, body.cc)
    except mail.MailError as e:
        raise HTTPException(400, str(e)) from None
    except ValueError:
        raise HTTPException(422, "Invalid email header") from None
    send_limiter.hit(key)
    db.add(Activity(lead_id=lead.id, user_id=user.id, kind="email",
                    body=f"Sent from {acct.email}\nSubject: {body.subject}\n\n{body.body}"[:5000]))
    lead_svc.touch(lead)
    audit(db, "email_sent", user_id=user.id, entity="lead", entity_id=lead.id,
          detail={"provider": acct.provider}, request=request)
    db.commit()
    return _detail(db, lead.id, user)
