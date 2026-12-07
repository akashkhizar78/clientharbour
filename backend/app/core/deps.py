"""Request dependencies: current user, CSRF check and role guards."""

from collections.abc import Callable

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Query, Session

from app.core.security import CSRF_HEADER, SESSION_COOKIE, csrf_matches, find_session
from app.db import get_db
from app.models import Lead, User, UserSession

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def get_session(request: Request, db: Session = Depends(get_db)) -> UserSession:
    sess = find_session(db, request.cookies.get(SESSION_COOKIE))
    if sess is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")
    if request.method not in SAFE_METHODS and not csrf_matches(sess, request.headers.get(CSRF_HEADER)):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "CSRF token missing or invalid")
    return sess


def current_user(sess: UserSession = Depends(get_session)) -> User:
    return sess.user


def require_roles(*roles: str) -> Callable[[User], User]:
    def guard(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not have access to this")
        return user

    return guard


def is_privileged(user: User) -> bool:
    """Admins and managers see every lead and every rep's numbers."""
    return user.role in ("admin", "manager")


def scope_leads(query: Query, user: User) -> Query:
    """Restrict a Lead query to what the user may see."""
    if is_privileged(user):
        return query
    return query.filter((Lead.setter_id == user.id) | (Lead.closer_id == user.id))


def get_lead_for_user(db: Session, lead_id: int, user: User) -> Lead:
    lead = scope_leads(db.query(Lead), user).filter(Lead.id == lead_id).first()
    if lead is None:
        # 404 rather than 403 so reps cannot probe which lead ids exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lead not found")
    return lead
