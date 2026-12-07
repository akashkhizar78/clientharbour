"""CSV/XLSX lead import with header matching and duplicate detection. Files are parsed in memory only."""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from openpyxl import load_workbook
from sqlalchemy.orm import Session

from app.models import STATUSES, Activity, Lead, User
from app.timeutil import to_naive_utc, utcnow

MAX_ROWS = 5000

HEADER_ALIASES = {
    "name": {"name", "lead name", "full name", "lead", "contact", "contact name"},
    "company": {"company", "company name", "business", "organisation", "organization"},
    "email": {"email", "e-mail", "email address"},
    "phone": {"phone", "phone #", "phone number", "mobile", "tel", "telephone"},
    "source": {"source", "lead source", "channel", "original source"},
    "setter": {"setter", "setter name", "setter owner"},
    "closer": {"closer", "closer name", "deal owner", "owner"},
    "status": {"status", "lead status", "stage", "deal stage"},
    "created_at": {"date created", "create date", "created", "created at", "created_at", "date"},
    "deal_value": {"deal value", "total deal value", "value", "amount"},
    "notes": {"notes", "note", "comments"},
}


def normalize_header(h: str) -> str:
    return re.sub(r"\s+", " ", str(h or "").strip().lower())


def normalize_phone(p: str | None) -> str | None:
    if not p:
        return None
    digits = re.sub(r"\D", "", str(p))
    return digits[-9:] if len(digits) >= 6 else None


@dataclass
class ImportResult:
    total_rows: int = 0
    ready: int = 0
    duplicates: list[dict] = field(default_factory=list)
    errors: list[dict] = field(default_factory=list)
    unmatched_columns: list[str] = field(default_factory=list)
    created: int = 0


def read_rows(filename: str, content: bytes) -> list[dict[str, str]]:
    name = filename.lower()
    if name.endswith(".csv"):
        text = content.decode("utf-8-sig", errors="replace")
        sample = text[:2048]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        return [dict(r) for r in csv.DictReader(io.StringIO(text), dialect=dialect)]
    if name.endswith(".xlsx"):
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        wb.close()
        if not rows:
            return []
        headers = [str(h) if h is not None else "" for h in rows[0]]
        return [{headers[i]: v for i, v in enumerate(r) if i < len(headers)} for r in rows[1:]]
    raise ValueError("Only .csv and .xlsx files are supported")


def _parse_date(value) -> datetime | None:
    if value in (None, ""):
        return None
    if isinstance(value, datetime):
        return to_naive_utc(value)
    if isinstance(value, date):
        return datetime.combine(value, datetime.min.time())
    s = str(value).strip()
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%m/%d/%Y", "%d.%m.%Y %H:%M"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    try:
        return to_naive_utc(datetime.fromisoformat(s))
    except ValueError:
        raise ValueError(f"Unrecognised date '{s}'") from None


def _parse_money(value) -> Decimal | None:
    if value in (None, ""):
        return None
    s = re.sub(r"[^\d,.\-]", "", str(value))
    if "," in s and "." not in s:
        s = s.replace(",", ".")
    s = s.replace(",", "")
    try:
        return Decimal(s)
    except InvalidOperation:
        raise ValueError(f"Unrecognised amount '{value}'") from None


def process(
    db: Session, filename: str, content: bytes, *, commit: bool, actor: User, status_labels: dict[str, str]
) -> ImportResult:
    rows = read_rows(filename, content)
    res = ImportResult(total_rows=len(rows))
    if len(rows) > MAX_ROWS:
        res.errors.append({"row": 0, "message": f"File has {len(rows)} rows; the limit is {MAX_ROWS}."})
        return res
    if not rows:
        return res

    # Map file headers to our fields
    mapping: dict[str, str] = {}
    for h in rows[0].keys():
        nh = normalize_header(h)
        target = next((k for k, aliases in HEADER_ALIASES.items() if nh in aliases), None)
        if target and target not in mapping.values():
            mapping[h] = target
        elif h:
            res.unmatched_columns.append(str(h))
    if "name" not in mapping.values():
        res.errors.append({"row": 0, "message": "No name column found (expected 'Name' or 'Lead Name')."})
        return res

    users = db.query(User).all()
    by_name = {u.full_name.strip().lower(): u for u in users}
    by_email = {u.email.lower(): u for u in users}
    label_to_status = {v.strip().lower(): k for k, v in status_labels.items()}
    label_to_status.update({k: k for k in STATUSES})

    existing_emails = {e.lower() for (e,) in db.query(Lead.email).filter(Lead.email.isnot(None)).all()}
    existing_phones = {normalize_phone(p) for (p,) in db.query(Lead.phone).filter(Lead.phone.isnot(None)).all()}
    seen_emails: set[str] = set()
    seen_phones: set[str] = set()

    def user_ref(v) -> User | None:
        if not v:
            return None
        key = str(v).strip().lower()
        return by_email.get(key) or by_name.get(key)

    for i, raw in enumerate(rows, start=2):  # row 1 is the header
        r = {mapping[k]: (str(v).strip() if isinstance(v, str) else v) for k, v in raw.items() if k in mapping}
        if not any(v not in (None, "") for v in r.values()):
            continue
        try:
            name = str(r.get("name") or "").strip()
            if not name:
                raise ValueError("Name is empty")
            email = (str(r.get("email") or "").strip().lower()) or None
            if email and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
                raise ValueError(f"Invalid email '{email}'")
            phone = str(r.get("phone") or "").strip() or None
            nphone = normalize_phone(phone)
            if (email and (email in existing_emails or email in seen_emails)) or (
                nphone and (nphone in existing_phones or nphone in seen_phones)
            ):
                res.duplicates.append({"row": i, "name": name, "email": email, "phone": phone})
                continue
            status = "new"
            if r.get("status"):
                status = label_to_status.get(str(r["status"]).strip().lower(), "")
                if not status:
                    raise ValueError(f"Unknown status '{r['status']}'")
            if status == "lost":
                raise ValueError("Lost leads are skipped on import (they need a loss reason)")
            created = _parse_date(r.get("created_at")) or utcnow()
            deal_value = _parse_money(r.get("deal_value"))
            if status == "won" and not deal_value:
                raise ValueError("Won leads need a deal value")
        except ValueError as e:
            res.errors.append({"row": i, "message": str(e)})
            continue

        if email:
            seen_emails.add(email)
        if nphone:
            seen_phones.add(nphone)
        res.ready += 1
        if not commit:
            continue
        setter = user_ref(r.get("setter"))
        closer = user_ref(r.get("closer"))
        if actor.role == "setter":
            setter = actor
        if actor.role == "closer":
            closer = actor
        lead = Lead(
            name=name[:160],
            company=(str(r.get("company") or "").strip() or None),
            email=email,
            phone=phone,
            source=(str(r.get("source") or "").strip() or None),
            setter_id=setter.id if setter else None,
            closer_id=closer.id if closer else None,
            status=status,
            created_at=created,
            deal_value=deal_value,
            won_at=created if status == "won" else None,
            setter_commission_pct=setter.default_commission_pct if setter else None,
            closer_commission_pct=closer.default_commission_pct if closer else None,
            custom_fields={},
        )
        db.add(lead)
        db.flush()
        if r.get("notes"):
            db.add(Activity(lead_id=lead.id, user_id=actor.id, kind="note", body=str(r["notes"])[:5000]))
        res.created += 1
    return res
