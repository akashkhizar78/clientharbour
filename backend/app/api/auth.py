from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core import security
from app.core.audit import audit, client_ip
from app.core.deps import current_user, get_session
from app.core.ratelimit import SlidingWindowLimiter
from app.db import get_db
from app.models import User, UserSession
from app.schemas import LoginIn, PasswordChange, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])

_s = get_settings()
login_limiter = SlidingWindowLimiter(_s.login_max_attempts, _s.login_window_seconds)


def _set_cookies(response: Response, token: str, csrf: str) -> None:
    s = get_settings()
    max_age = s.session_hours * 3600
    response.set_cookie(
        security.SESSION_COOKIE, token, max_age=max_age, httponly=True, secure=s.cookie_secure,
        samesite="lax", path="/",
    )
    # Readable by the frontend JS so it can echo it in the X-CSRF-Token header.
    response.set_cookie(
        security.CSRF_COOKIE, csrf, max_age=max_age, httponly=False, secure=s.cookie_secure,
        samesite="lax", path="/",
    )


@router.post("/login", response_model=UserOut)
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    ip_key, email_key = f"ip:{client_ip(request)}", f"email:{email}"
    if login_limiter.is_blocked(ip_key) or login_limiter.is_blocked(email_key):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts. Try again in a few minutes.")

    user = db.query(User).filter(User.email == email).first()
    ok = security.verify_password(body.password, user.password_hash if user else None)
    if not user or not ok or not user.is_active:
        login_limiter.hit(ip_key)
        login_limiter.hit(email_key)
        audit(db, "login_failed", user_id=user.id if user else None, detail={"email": email}, request=request)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password")

    login_limiter.reset(email_key)
    token, csrf = security.create_session(db, user)
    audit(db, "login", user_id=user.id, request=request)
    db.commit()
    _set_cookies(response, token, csrf)
    return user


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, sess: UserSession = Depends(get_session),
           db: Session = Depends(get_db)):
    audit(db, "logout", user_id=sess.user_id, request=request)
    db.delete(db.merge(sess))
    db.commit()
    response.delete_cookie(security.SESSION_COOKIE, path="/")
    response.delete_cookie(security.CSRF_COOKIE, path="/")


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.post("/password", status_code=204)
def change_password(body: PasswordChange, request: Request, response: Response,
                    user: User = Depends(current_user), db: Session = Depends(get_db)):
    user = db.merge(user)
    if not security.verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is wrong")
    user.password_hash = security.hash_password(body.new_password)
    security.revoke_user_sessions(db, user.id)  # sign out everywhere else
    token, csrf = security.create_session(db, user)
    audit(db, "password_change", user_id=user.id, request=request)
    db.commit()
    _set_cookies(response, token, csrf)
