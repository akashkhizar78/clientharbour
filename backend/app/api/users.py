from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core import security
from app.core.audit import audit
from app.core.deps import current_user, require_roles
from app.db import get_db
from app.models import AuditLog, User
from app.schemas import UserBrief, UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/api/users", tags=["users"])
admin_only = require_roles("admin")


@router.get("", response_model=list[UserBrief])
def list_users(_: User = Depends(current_user), db: Session = Depends(get_db)):
    """Names and roles for dropdowns. Every signed-in user can see this."""
    return db.query(User).order_by(User.full_name).all()


@router.get("/full", response_model=list[UserOut])
def list_users_full(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    return db.query(User).order_by(User.full_name).all()


@router.post("", response_model=UserOut, status_code=201)
def create_user(body: UserCreate, request: Request, admin: User = Depends(admin_only),
                db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "A user with this email already exists")
    user = User(
        email=email,
        full_name=body.full_name.strip(),
        role=body.role,
        password_hash=security.hash_password(body.password),
        default_commission_pct=body.default_commission_pct,
    )
    db.add(user)
    db.flush()
    audit(db, "user_create", user_id=admin.id, entity="user", entity_id=user.id,
          detail={"role": body.role}, request=request)
    db.commit()
    return user


@router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: int, body: UserUpdate, request: Request, admin: User = Depends(admin_only),
                db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    data = body.model_dump(exclude_unset=True)
    if user.id == admin.id and (data.get("role", "admin") != "admin" or data.get("is_active") is False):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot remove your own admin access")
    password = data.pop("password", None)
    for k, v in data.items():
        setattr(user, k, v)
    if password:
        user.password_hash = security.hash_password(password)
    if password or data.get("is_active") is False or "role" in data:
        security.revoke_user_sessions(db, user.id)
    audit(db, "user_update", user_id=admin.id, entity="user", entity_id=user.id,
          detail={"fields": sorted([*data.keys(), *(["password"] if password else [])])}, request=request)
    db.commit()
    return user


@router.get("/audit")
def audit_log(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(300).all()
    names = {u.id: u.full_name for u in db.query(User).all()}
    return [
        {
            "id": r.id,
            "created_at": r.created_at,
            "user": names.get(r.user_id),
            "action": r.action,
            "entity": r.entity,
            "entity_id": r.entity_id,
            "detail": r.detail,
            "ip": r.ip,
        }
        for r in rows
    ]
