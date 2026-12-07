"""Lead import with HubSpot-style column mapping.

1. Read rows from a source: a CSV/XLSX file, text pasted from a spreadsheet, or a
   Google Sheets link shared as "Anyone with the link can view".
2. analyze() suggests a field for every column: first by the column name (including
   the names HubSpot, Salesforce and Pipedrive use in their exports), then by looking
   at the values (emails, phone numbers, LinkedIn URLs, dates).
3. The user reviews or changes the mapping ("Don't import" skips a column).
4. process() validates every row, skips duplicates (same email or phone) and, when
   committing, creates the leads. Nothing is stored until the user confirms.
"""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from urllib.parse import parse_qs, urlparse

import httpx
from openpyxl import load_workbook
from sqlalchemy.orm import Session

from app.models import STATUSES, Activity, Lead, User
from app.timeutil import to_naive_utc, utcnow

MAX_ROWS = 5000
MAX_BYTES = 5 * 1024 * 1024
SKIP = "skip"

FIELDS: dict[str, str] = {
    "name": "Full name",
    "first_name": "First name",
    "last_name": "Last name",
    "company": "Company",
    "email": "Email",
    "phone": "Phone number",
    "linkedin_url": "LinkedIn URL",
    "source": "Lead source",
    "setter": "Setter",
    "closer": "Closer (deal owner)",
    "status": "Deal stage",
    "created_at": "Create date",
    "deal_value": "Amount",
    "notes": "Notes",
}

# Column names we recognise, including common HubSpot, Salesforce and Pipedrive export headers.
HEADER_ALIASES: dict[str, set[str]] = {
    "name": {"name", "lead name", "full name", "lead", "contact", "contact name", "person", "person name",
             "deal name", "customer", "client", "client name", "prospect"},
    "first_name": {"first name", "firstname", "first", "given name", "forename"},
    "last_name": {"last name", "lastname", "last", "surname", "family name"},
    "company": {"company", "company name", "business", "organisation", "organization", "organization name",
                "account", "account name", "associated company", "brand"},
    "email": {"email", "e-mail", "email address", "e-mail address", "work email", "personal email", "mail"},
    "phone": {"phone", "phone #", "phone number", "mobile", "mobile phone", "mobile phone number", "tel",
              "telephone", "cell", "whatsapp", "work phone"},
    "linkedin_url": {"linkedin", "linkedin url", "linkedin profile", "linkedin profile url", "linkedin bio"},
    "source": {"source", "lead source", "channel", "original source", "original traffic source", "utm source",
               "how did you hear about us", "campaign"},
    "setter": {"setter", "setter name", "setter owner", "sdr", "appointment setter", "booked by"},
    "closer": {"closer", "closer name", "deal owner", "owner", "contact owner", "lead owner", "record owner",
               "sales rep", "rep", "account executive", "ae"},
    "status": {"status", "lead status", "stage", "deal stage", "pipeline stage", "lifecycle stage"},
    "created_at": {"date created", "create date", "created", "created at", "created_at", "created date",
                   "date", "date added", "added on", "lead created"},
    "deal_value": {"deal value", "total deal value", "value", "amount", "deal amount", "price", "revenue",
                   "opportunity amount", "contract value"},
    "notes": {"notes", "note", "comments", "comment", "description", "message", "remarks"},
}

_PREFIXES = re.compile(r"^(person|deal|organization|organisation|lead|contact|company|account)\s*[-:]\s*")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^\+?[\d\s().-]{7,20}$")
LINKEDIN_RE = re.compile(r"^(https?://)?([a-z]{2,3}\.)?linkedin\.com/\S+$", re.I)


class ImportSourceError(ValueError):
    """A problem with the source itself (bad link, unreadable file). Safe to show."""


def normalize_header(h) -> str:
    s = re.sub(r"[_\s]+", " ", str(h or "").strip().lower())
    return _PREFIXES.sub("", s).strip()


def normalize_phone(p: str | None) -> str | None:
    if not p:
        return None
    digits = re.sub(r"\D", "", str(p))
    return digits[-9:] if len(digits) >= 6 else None


# ------------------------------------------------------------------ sources


def _rows_from_csv_text(text: str) -> list[dict]:
    text = text.lstrip("﻿")
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel_tab if "\t" in sample else csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    return [{k: v for k, v in r.items() if k is not None} for r in reader]


def read_file(filename: str, content: bytes) -> list[dict]:
    name = filename.lower()
    if name.endswith((".csv", ".tsv", ".txt")):
        return _rows_from_csv_text(content.decode("utf-8-sig", errors="replace"))
    if name.endswith(".xlsx"):
        try:
            wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        except Exception:  # noqa: BLE001 (corrupt files raise many different errors)
            raise ImportSourceError("Could not read this Excel file") from None
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        wb.close()
        if not rows:
            return []
        headers = [str(h).strip() if h is not None else "" for h in rows[0]]
        return [{headers[i]: v for i, v in enumerate(r) if i < len(headers) and headers[i]} for r in rows[1:]]
    raise ImportSourceError("Upload a .csv or .xlsx file")


def read_pasted(text: str) -> list[dict]:
    if not text.strip():
        raise ImportSourceError("Paste at least a header row and one row of data")
    return _rows_from_csv_text(text)


def google_sheet_csv_url(url: str) -> str:
    """Turn any Google Sheets share link into its CSV export link. Only docs.google.com is allowed."""
    p = urlparse(url.strip())
    m = re.match(r"^/spreadsheets/d/([A-Za-z0-9_-]{20,})", p.path or "")
    if p.scheme != "https" or p.hostname != "docs.google.com" or not m:
        raise ImportSourceError("Paste a Google Sheets link (https://docs.google.com/spreadsheets/d/...)")
    gid = parse_qs(p.query).get("gid", [None])[0] or (re.search(r"gid=(\d+)", p.fragment or "") or [None, None])[1]
    out = f"https://docs.google.com/spreadsheets/d/{m.group(1)}/export?format=csv"
    return out + (f"&gid={gid}" if gid and str(gid).isdigit() else "")


_ALLOWED_SHEET_HOSTS = ("docs.google.com",)
_ALLOWED_REDIRECT_SUFFIX = ".googleusercontent.com"


def read_google_sheet(url: str) -> list[dict]:
    target = google_sheet_csv_url(url)
    try:
        with httpx.Client(timeout=20, follow_redirects=False) as client:
            for _ in range(5):  # follow redirects by hand, only to Google hosts
                with client.stream("GET", target) as r:
                    if r.is_redirect:
                        nxt = r.headers.get("location", "")
                        host = urlparse(nxt).hostname or ""
                        if not (host in _ALLOWED_SHEET_HOSTS or host.endswith(_ALLOWED_REDIRECT_SUFFIX)) \
                                or not nxt.startswith("https://"):
                            raise ImportSourceError("The sheet isn't shared publicly. Set sharing to "
                                                    "'Anyone with the link can view'.")
                        target = nxt
                        continue
                    if r.status_code != 200 or "text/csv" not in r.headers.get("content-type", ""):
                        raise ImportSourceError("Couldn't read the sheet. Set sharing to 'Anyone with the link "
                                                "can view' and try again.")
                    data = b""
                    for chunk in r.iter_bytes():
                        data += chunk
                        if len(data) > MAX_BYTES:
                            raise ImportSourceError("The sheet is larger than 5 MB")
                    return _rows_from_csv_text(data.decode("utf-8-sig", errors="replace"))
    except httpx.HTTPError:
        raise ImportSourceError("Couldn't reach Google Sheets from the server") from None
    raise ImportSourceError("Too many redirects from Google Sheets")


# ------------------------------------------------------------------ detection


def _looks_like_date(v) -> bool:
    if isinstance(v, (date, datetime)):
        return True
    try:
        return _parse_date(v) is not None
    except ValueError:
        return False


def _detect_by_content(values: list) -> str | None:
    vals = [str(v).strip() for v in values if v not in (None, "")][:50]
    if len(vals) < 1:
        return None

    def share(pred) -> float:
        return sum(1 for v in vals if pred(v)) / len(vals)

    if share(lambda v: EMAIL_RE.match(v)) >= 0.6:
        return "email"
    if share(lambda v: LINKEDIN_RE.match(v)) >= 0.6:
        return "linkedin_url"
    if share(lambda v: PHONE_RE.match(v) and len(re.sub(r"\D", "", v)) >= 7) >= 0.6:
        return "phone"
    if share(lambda v: _looks_like_date(v) and not re.fullmatch(r"\d+(\.\d+)?", v)) >= 0.6:
        return "created_at"
    return None


def analyze(rows: list[dict], custom_defs: list[dict]) -> list[dict]:
    """Suggest a field for each column, HubSpot style: by name first, then by values."""
    headers = list(rows[0].keys()) if rows else []
    custom_by_name = {normalize_header(c["label"]): f"custom:{c['key']}" for c in custom_defs}
    custom_by_name.update({normalize_header(c["key"]): f"custom:{c['key']}" for c in custom_defs})
    used: set[str] = set()
    out = []
    for h in headers:
        nh = normalize_header(h)
        values = [r.get(h) for r in rows[:200]]
        suggestion, method = None, None
        if nh in custom_by_name:
            suggestion, method = custom_by_name[nh], "name"
        else:
            suggestion = next((f for f, aliases in HEADER_ALIASES.items() if nh in aliases), None)
            method = "name" if suggestion else None
        if not suggestion:
            suggestion = _detect_by_content(values)
            method = "values" if suggestion else None
        if suggestion in used:  # one column per field
            suggestion, method = None, None
        if suggestion:
            used.add(suggestion)
        samples = [str(v).strip() for v in values if v not in (None, "")][:3]
        out.append({"header": str(h), "field": suggestion or SKIP, "method": method, "samples": samples})
    # A full-name column beats first/last; first+last together stand in for a name.
    fields = {c["field"] for c in out}
    if "name" in fields and ("first_name" in fields or "last_name" in fields):
        for c in out:
            if c["field"] in ("first_name", "last_name"):
                c["field"], c["method"] = SKIP, None
    return out


# ------------------------------------------------------------------ parsing helpers


def _parse_date(value) -> datetime | None:
    if value in (None, ""):
        return None
    if isinstance(value, datetime):
        return to_naive_utc(value)
    if isinstance(value, date):
        return datetime.combine(value, datetime.min.time())
    s = str(value).strip()
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d", "%d.%m.%Y", "%d.%m.%Y %H:%M", "%d/%m/%Y",
                "%m/%d/%Y", "%m/%d/%Y %H:%M", "%d-%m-%Y", "%b %d, %Y", "%d %b %Y", "%B %d, %Y"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    try:
        return to_naive_utc(datetime.fromisoformat(s.replace("Z", "+00:00")))
    except ValueError:
        raise ValueError(f"Unrecognised date '{s}'") from None


def _parse_money(value) -> Decimal | None:
    if value in (None, ""):
        return None
    if isinstance(value, (int, float, Decimal)):
        return Decimal(str(value))
    s = re.sub(r"[^\d,.\-]", "", str(value))
    if "," in s and "." not in s:
        s = s.replace(",", ".") if len(s.split(",")[-1]) <= 2 else s.replace(",", "")
    s = s.replace(",", "")
    try:
        return Decimal(s)
    except InvalidOperation:
        raise ValueError(f"Unrecognised amount '{value}'") from None


def _clean_linkedin(v: str) -> str:
    v = v.strip()
    if not LINKEDIN_RE.match(v):
        raise ValueError(f"Not a LinkedIn URL '{v[:60]}'")
    if not v.lower().startswith("http"):
        v = "https://" + v
    return re.sub(r"^http://", "https://", v)


# ------------------------------------------------------------------ processing


@dataclass
class ImportResult:
    total_rows: int = 0
    ready: int = 0
    duplicates: list[dict] = field(default_factory=list)
    errors: list[dict] = field(default_factory=list)
    unmatched_columns: list[str] = field(default_factory=list)
    created: int = 0
    columns: list[dict] = field(default_factory=list)


def process(
    db: Session,
    rows: list[dict],
    *,
    mapping: dict[str, str] | None,
    commit: bool,
    actor: User,
    status_labels: dict[str, str],
    custom_defs: list[dict],
) -> ImportResult:
    res = ImportResult(total_rows=len(rows))
    if len(rows) > MAX_ROWS:
        res.errors.append({"row": 0, "message": f"There are {len(rows)} rows; the limit is {MAX_ROWS} per import."})
        return res
    if not rows:
        res.errors.append({"row": 0, "message": "No rows found. The first row must be column headers."})
        return res

    res.columns = analyze(rows, custom_defs)
    if mapping is None:
        mapping = {c["header"]: c["field"] for c in res.columns}
    else:  # user-chosen mapping: keep only known fields and headers
        allowed = set(FIELDS) | {f"custom:{c['key']}" for c in custom_defs} | {SKIP}
        headers = {c["header"] for c in res.columns}
        mapping = {h: f for h, f in mapping.items() if h in headers and f in allowed}
        for c in res.columns:
            c["field"] = mapping.get(c["header"], SKIP)
    chosen = [f for f in mapping.values() if f != SKIP]
    if len(chosen) != len(set(chosen)):
        res.errors.append({"row": 0, "message": "Two columns are mapped to the same field. Pick one."})
        return res
    res.unmatched_columns = [h for h, f in mapping.items() if f == SKIP]
    if not ({"name", "first_name", "last_name", "email"} & set(chosen)):
        res.errors.append({"row": 0, "message": "Map a name column (Full name, or First and Last name), or Email."})
        return res

    custom_types = {f"custom:{c['key']}": c.get("type", "text") for c in custom_defs}
    users = db.query(User).all()
    by_name = {u.full_name.strip().lower(): u for u in users}
    by_email = {u.email.lower(): u for u in users}
    label_to_status = {v.strip().lower(): k for k, v in status_labels.items()}
    label_to_status.update({k: k for k in STATUSES})
    label_to_status.update({"won": "won", "closed won": "won", "lost": "lost", "closed lost": "lost",
                            "lead": "new", "open": "new", "new lead": "new", "in progress": "follow_up",
                            "contacted": "follow_up", "qualified": "proposal", "proposal sent": "proposal"})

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
        r: dict = {}
        custom: dict = {}
        for h, f in mapping.items():
            if f == SKIP:
                continue
            v = raw.get(h)
            v = v.strip() if isinstance(v, str) else v
            if f.startswith("custom:"):
                if v not in (None, ""):
                    custom[f[7:]] = v
            else:
                r[f] = v
        if not any(v not in (None, "") for v in [*r.values(), *custom.values()]):
            continue
        try:
            name = str(r.get("name") or "").strip()
            if not name:
                name = " ".join(str(r.get(k) or "").strip() for k in ("first_name", "last_name")).strip()
            email = (str(r.get("email") or "").strip().lower()) or None
            if not name and email:
                name = email.split("@")[0].replace(".", " ").title()
            if not name:
                raise ValueError("Name is empty")
            if email and not EMAIL_RE.match(email):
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
                    raise ValueError(f"Unknown deal stage '{r['status']}'")
            if status == "lost":
                raise ValueError("Closed Lost leads are skipped on import (they need a closed lost reason)")
            created = _parse_date(r.get("created_at")) or utcnow()
            deal_value = _parse_money(r.get("deal_value"))
            if status == "won" and not deal_value:
                raise ValueError("Closed Won leads need an amount")
            linkedin = _clean_linkedin(str(r["linkedin_url"])) if r.get("linkedin_url") else None
            for k, v in list(custom.items()):
                t = custom_types.get(f"custom:{k}")
                if t == "number":
                    custom[k] = float(_parse_money(v) or 0)
                elif t == "date":
                    d = _parse_date(v)
                    custom[k] = d.date().isoformat() if d else None
                else:
                    custom[k] = str(v)[:1000]
        except (ValueError, ArithmeticError) as e:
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
            company=(str(r.get("company") or "").strip()[:160] or None),
            email=email,
            phone=phone[:50] if phone else None,
            linkedin_url=linkedin,
            source=(str(r.get("source") or "").strip()[:80] or None),
            setter_id=setter.id if setter else None,
            closer_id=closer.id if closer else None,
            status=status,
            created_at=created,
            deal_value=deal_value,
            won_at=created if status == "won" else None,
            setter_commission_pct=setter.default_commission_pct if setter else None,
            closer_commission_pct=closer.default_commission_pct if closer else None,
            custom_fields=custom,
        )
        db.add(lead)
        db.flush()
        if r.get("notes"):
            db.add(Activity(lead_id=lead.id, user_id=actor.id, kind="note", body=str(r["notes"])[:5000]))
        res.created += 1
    return res
