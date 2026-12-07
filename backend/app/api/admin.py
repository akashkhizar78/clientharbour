"""Settings, import and export."""

import csv
import io

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, selectinload

from app.core.audit import audit
from app.core.deps import current_user, require_roles, scope_leads
from app.db import get_db
from app.models import Lead, User
from app.schemas import SettingsUpdate
from app.services import importer, settings_store
from app.services import leads as lead_svc
from app.timeutil import utcnow

router = APIRouter(prefix="/api", tags=["admin"])

MAX_UPLOAD_BYTES = 5 * 1024 * 1024


@router.get("/settings")
def get_settings_(_: User = Depends(current_user), db: Session = Depends(get_db)):
    return settings_store.get_all(db)


@router.patch("/settings")
def update_settings(body: SettingsUpdate, request: Request, user: User = Depends(require_roles("admin")),
                    db: Session = Depends(get_db)):
    data = body.model_dump(exclude_unset=True, mode="json")
    settings_store.set_many(db, data)
    audit(db, "settings_update", user_id=user.id, detail={"keys": sorted(data)}, request=request)
    db.commit()
    return settings_store.get_all(db)


@router.post("/import")
async def import_leads(
    request: Request,
    file: UploadFile = File(...),
    dry_run: bool = Query(default=True),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    name = (file.filename or "").lower()
    if not name.endswith((".csv", ".xlsx")):
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Upload a .csv or .xlsx file")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File is larger than 5 MB")
    try:
        res = importer.process(
            db, name, content, commit=not dry_run, actor=user,
            status_labels=settings_store.get(db, "status_labels"),
        )
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    except Exception:  # noqa: BLE001  (corrupt files raise many different errors)
        raise HTTPException(422, "Could not read this file") from None
    if dry_run:
        db.rollback()
    else:
        audit(db, "import", user_id=user.id, detail={"created": res.created, "file_rows": res.total_rows},
              request=request)
        db.commit()
    return res.__dict__ | {"dry_run": dry_run}


def _safe_cell(value) -> str:
    """Stop spreadsheet formula injection: prefix cells that start with = + - @ (and tab/CR)."""
    s = "" if value is None else str(value)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s


EXPORT_COLUMNS = [
    ("id", "ID"), ("name", "Lead Name"), ("company", "Company"), ("email", "Email"), ("phone", "Phone"),
    ("source", "Lead Source"), ("setter_name", "Setter"), ("closer_name", "Closer"), ("status", "Deal Stage"),
    ("created_at", "Create Date"), ("first_contact_at", "First Contacted"), ("speed_to_lead_minutes",
    "Speed to Lead (min)"), ("meeting_booked", "Date Meeting Booked"), ("meeting_date", "Date of Meeting"),
    ("meeting_status", "Meeting Status"), ("offer_made", "Offer Made"), ("sale_type", "Sale Type"),
    ("loss_reason", "Closed Lost Reason"), ("deposits", "Deposit Amount"), ("deal_value", "Amount"),
    ("cash_collected", "Cash Collected"), ("paid_in_full_on", "Date Paid In Full"), ("refunds", "Refunds"),
    ("setter_commission_pct", "Setter %"), ("closer_commission_pct", "Closer %"),
    ("setter_earnings", "Setter Earnings"), ("closer_earnings", "Closer Earnings"),
    ("last_touch_at", "Last Contacted"), ("flags", "At Risk"),
]


@router.get("/export/leads.csv")
def export_csv(request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    cfg = settings_store.get_all(db)
    users = {u.id: u for u in db.query(User).all()}
    leads = (
        scope_leads(db.query(Lead), user)
        .options(selectinload(Lead.meetings), selectinload(Lead.payments))
        .order_by(Lead.created_at.desc())
        .all()
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([label for _, label in EXPORT_COLUMNS])
    for ld in leads:
        r = lead_svc.serialize(ld, cfg, users, user)
        mt = r["meeting"] or {}
        r["meeting_booked"] = mt.get("booked_at")
        r["meeting_date"] = mt.get("scheduled_for")
        r["meeting_status"] = mt.get("status")
        r["status"] = cfg["status_labels"].get(r["status"], r["status"])
        r["flags"] = "; ".join(r["flags"]["reasons"])
        w.writerow([_safe_cell(r.get(k)) for k, _ in EXPORT_COLUMNS])
    audit(db, "export_csv", user_id=user.id, detail={"rows": len(leads)}, request=request)
    db.commit()
    filename = f"clientharbour-leads-{utcnow().date().isoformat()}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
