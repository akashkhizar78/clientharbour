"""Email connectors: Gmail (OAuth 2.0, gmail.send scope only) and any SMTP server.

How it works, in the same way CRMs like HubSpot connect a personal inbox:
- Each user connects their own mailbox. Emails go out from their real address.
- Secrets (Gmail refresh token, SMTP password) are encrypted with SECRET_KEY before
  they touch the database, and are never sent back to the browser.
- Every sent email is logged on the lead's activity timeline and in the audit log.
"""

from __future__ import annotations

import base64
import hashlib
import json
import secrets
import smtplib
import ssl
from datetime import timedelta
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import EmailAccount, OAuthState, User
from app.timeutil import utcnow

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105 (URL, not a secret)
GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke"
GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
GMAIL_SCOPES = "openid email https://www.googleapis.com/auth/gmail.send"
STATE_TTL = timedelta(minutes=10)


class MailError(Exception):
    """A problem the user can act on. The message is safe to show."""


# ------------------------------------------------------------------ encryption


def encryption_ready() -> bool:
    """A real key: long enough and not the placeholder from .env.example."""
    key = get_settings().secret_key
    return len(key) >= 32 and not key.startswith("change-me")


def _fernet() -> Fernet:
    key = get_settings().secret_key
    if not encryption_ready():
        raise MailError("Email connectors need a random SECRET_KEY (32+ characters) in the server's .env file.")
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(key.encode()).digest()))


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        raise MailError("Stored credentials can't be read (SECRET_KEY changed?). Reconnect your email.") from None


# ------------------------------------------------------------------ status


def gmail_configured() -> bool:
    s = get_settings()
    return bool(s.google_client_id and s.google_client_secret and encryption_ready())


def status(db: Session, user: User) -> dict:
    acct = db.query(EmailAccount).filter(EmailAccount.user_id == user.id).first()
    return {
        "encryption_ready": encryption_ready(),
        "gmail_available": gmail_configured(),
        "redirect_uri": redirect_uri(),
        "account": None
        if acct is None
        else {
            "provider": acct.provider,
            "email": acct.email,
            "display_name": acct.display_name,
            "smtp_host": acct.smtp_host,
            "connected_at": acct.created_at,
            "last_used_at": acct.last_used_at,
            "last_error": acct.last_error,
        },
    }


# ------------------------------------------------------------------ Gmail OAuth


def redirect_uri() -> str:
    return f"{get_settings().public_url}/api/connectors/gmail/callback"


def gmail_start(db: Session, user: User) -> str:
    if not gmail_configured():
        raise MailError("Gmail isn't set up on this server yet. An admin needs to add the Google keys "
                        "(see the install guide).")
    state = secrets.token_urlsafe(32)
    db.query(OAuthState).filter(OAuthState.created_at < utcnow() - STATE_TTL).delete()
    db.add(OAuthState(state_hash=hashlib.sha256(state.encode()).hexdigest(), user_id=user.id, provider="gmail"))
    db.commit()
    params = {
        "client_id": get_settings().google_client_id,
        "redirect_uri": redirect_uri(),
        "response_type": "code",
        "scope": GMAIL_SCOPES,
        "access_type": "offline",  # we need a refresh token to send later
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": state,
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def _email_from_id_token(id_token: str) -> str:
    """The id_token comes straight from Google's token endpoint over TLS, so its claims can be read directly."""
    try:
        payload = id_token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except (IndexError, ValueError):
        raise MailError("Google returned an unexpected response. Try again.") from None
    if not claims.get("email") or claims.get("email_verified") is False:
        raise MailError("Google didn't share a verified email address.")
    return claims["email"]


def gmail_callback(db: Session, user: User, code: str, state: str) -> EmailAccount:
    row = (
        db.query(OAuthState)
        .filter(OAuthState.state_hash == hashlib.sha256(state.encode()).hexdigest(), OAuthState.provider == "gmail")
        .first()
    )
    if row is None or row.user_id != user.id or row.created_at < utcnow() - STATE_TTL:
        raise MailError("This Gmail connection link has expired. Start again from Connectors.")
    db.delete(row)
    s = get_settings()
    try:
        r = httpx.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": s.google_client_id,
                "client_secret": s.google_client_secret,
                "redirect_uri": redirect_uri(),
                "grant_type": "authorization_code",
            },
            timeout=20,
        )
    except httpx.HTTPError:
        raise MailError("Couldn't reach Google. Check the server's internet connection.") from None
    if r.status_code != 200:
        raise MailError("Google refused the connection. Check the OAuth client settings and try again.")
    tokens = r.json()
    refresh = tokens.get("refresh_token")
    if not refresh:
        raise MailError("Google didn't return offline access. Remove ClientHarbour from your Google account's "
                        "third-party access and connect again.")
    if "gmail.send" not in tokens.get("scope", ""):
        raise MailError("Permission to send email wasn't granted. Connect again and tick the Gmail box.")
    email = _email_from_id_token(tokens.get("id_token", ""))
    return _save_account(db, user, provider="gmail", email=email, secret=refresh)


def _gmail_access_token(acct: EmailAccount) -> str:
    s = get_settings()
    try:
        r = httpx.post(
            GOOGLE_TOKEN_URL,
            data={
                "client_id": s.google_client_id,
                "client_secret": s.google_client_secret,
                "refresh_token": decrypt(acct.secret_enc),
                "grant_type": "refresh_token",
            },
            timeout=20,
        )
    except httpx.HTTPError:
        raise MailError("Couldn't reach Google. Try again in a minute.") from None
    if r.status_code != 200:
        raise MailError("Gmail access was revoked or expired. Reconnect Gmail in Connectors.")
    return r.json()["access_token"]


# ------------------------------------------------------------------ SMTP


def _smtp_connect(host: str, port: int, security: str, username: str, password: str) -> smtplib.SMTP:
    ctx = ssl.create_default_context()
    try:
        if security == "ssl":
            conn: smtplib.SMTP = smtplib.SMTP_SSL(host, port, timeout=20, context=ctx)
        else:
            conn = smtplib.SMTP(host, port, timeout=20)
            conn.starttls(context=ctx)
        conn.login(username, password)
        return conn
    except smtplib.SMTPAuthenticationError:
        raise MailError("The email server rejected the username or password. For Gmail and Outlook, use an app "
                        "password.") from None
    except (smtplib.SMTPException, OSError):
        raise MailError(f"Couldn't connect to {host}:{port}. Check the server, port and security setting.") from None


def smtp_connect_account(db: Session, user: User, data) -> EmailAccount:
    conn = _smtp_connect(data.host, data.port, data.security, data.username, data.password)
    conn.quit()
    acct = _save_account(db, user, provider="smtp", email=data.from_email, secret=data.password,
                         display_name=data.from_name)
    acct.smtp_host, acct.smtp_port = data.host, data.port
    acct.smtp_security, acct.smtp_username = data.security, data.username
    return acct


# ------------------------------------------------------------------ shared


def _save_account(db: Session, user: User, *, provider: str, email: str, secret: str,
                  display_name: str | None = None) -> EmailAccount:
    acct = db.query(EmailAccount).filter(EmailAccount.user_id == user.id).first()
    if acct is None:
        acct = EmailAccount(user_id=user.id)
        db.add(acct)
    acct.provider, acct.email, acct.secret_enc = provider, email, encrypt(secret)
    acct.display_name = display_name or user.full_name
    acct.smtp_host = acct.smtp_port = acct.smtp_security = acct.smtp_username = None
    acct.created_at, acct.last_error, acct.last_used_at = utcnow(), None, None
    return acct


def disconnect(db: Session, user: User) -> None:
    acct = db.query(EmailAccount).filter(EmailAccount.user_id == user.id).first()
    if acct is None:
        return
    if acct.provider == "gmail":
        try:  # best effort: tell Google to forget the grant
            httpx.post(GOOGLE_REVOKE_URL, data={"token": decrypt(acct.secret_enc)}, timeout=10)
        except (httpx.HTTPError, MailError):
            pass
    db.delete(acct)


def build_message(acct: EmailAccount, to: str, subject: str, body: str, cc: str | None = None) -> EmailMessage:
    msg = EmailMessage()  # raises on header injection (newlines in headers)
    msg["From"] = formataddr((acct.display_name or "", acct.email))
    msg["To"] = to
    if cc:
        msg["Cc"] = cc
    msg["Subject"] = subject
    msg["Message-ID"] = make_msgid(domain=acct.email.split("@")[-1])
    msg.set_content(body)
    return msg


def send(db: Session, user: User, to: str, subject: str, body: str, cc: str | None = None) -> EmailAccount:
    acct = db.query(EmailAccount).filter(EmailAccount.user_id == user.id).first()
    if acct is None:
        raise MailError("Connect your email first (Connectors).")
    msg = build_message(acct, to, subject, body, cc)
    try:
        if acct.provider == "gmail":
            token = _gmail_access_token(acct)
            raw = base64.urlsafe_b64encode(msg.as_bytes()).decode()
            try:
                r = httpx.post(GMAIL_SEND_URL, json={"raw": raw}, headers={"Authorization": f"Bearer {token}"},
                               timeout=30)
            except httpx.HTTPError:
                raise MailError("Couldn't reach Gmail. Try again in a minute.") from None
            if r.status_code == 429:
                raise MailError("Gmail's sending limit was reached. Try again later.")
            if r.status_code >= 400:
                raise MailError("Gmail refused the message. Reconnect Gmail if this keeps happening.")
        else:
            conn = _smtp_connect(acct.smtp_host or "", acct.smtp_port or 587, acct.smtp_security or "starttls",
                                 acct.smtp_username or acct.email, decrypt(acct.secret_enc))
            try:
                conn.send_message(msg)
            except smtplib.SMTPException:
                raise MailError("The email server refused the message.") from None
            finally:
                try:
                    conn.quit()
                except smtplib.SMTPException:
                    pass
    except MailError as e:
        acct.last_error = str(e)[:255]
        db.commit()
        raise
    acct.last_used_at, acct.last_error = utcnow(), None
    return acct
