import hashlib
import hmac
import secrets
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import User, UserSession
from app.timeutil import utcnow

_hasher = PasswordHasher()  # Argon2id with library defaults
SESSION_COOKIE = "ch_session"
CSRF_COOKIE = "ch_csrf"
CSRF_HEADER = "X-CSRF-Token"
MIN_PASSWORD_LENGTH = 10

# Used to keep login timing similar for unknown emails.
_DUMMY_HASH = _hasher.hash("timing-equaliser-not-a-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def create_session(db: Session, user: User) -> tuple[str, str]:
    """Create a server-side session. Returns (session_token, csrf_token); only hashes are stored."""
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(32)
    hours = get_settings().session_hours
    db.add(
        UserSession(
            token_hash=sha256(token),
            csrf_hash=sha256(csrf),
            user_id=user.id,
            expires_at=utcnow() + timedelta(hours=hours),
        )
    )
    db.commit()
    return token, csrf


def find_session(db: Session, token: str | None) -> UserSession | None:
    if not token:
        return None
    sess = db.query(UserSession).filter(UserSession.token_hash == sha256(token)).first()
    if sess is None or sess.expires_at < utcnow() or not sess.user.is_active:
        return None
    return sess


def csrf_matches(sess: UserSession, header_value: str | None) -> bool:
    if not header_value:
        return False
    return hmac.compare_digest(sess.csrf_hash, sha256(header_value))


def revoke_user_sessions(db: Session, user_id: int) -> None:
    db.query(UserSession).filter(UserSession.user_id == user_id).delete()
