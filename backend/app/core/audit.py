from fastapi import Request
from sqlalchemy.orm import Session

from app.models import AuditLog


def client_ip(request: Request | None) -> str | None:
    if request is None or request.client is None:
        return None
    return request.client.host


def audit(
    db: Session,
    action: str,
    *,
    user_id: int | None = None,
    entity: str | None = None,
    entity_id: int | None = None,
    detail: dict | None = None,
    request: Request | None = None,
) -> None:
    """Add an audit entry to the current transaction. Never put secrets or full PII in `detail`."""
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            entity=entity,
            entity_id=entity_id,
            detail=detail or {},
            ip=client_ip(request),
        )
    )
