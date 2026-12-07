import json
import smtplib

import pytest

from app.config import get_settings
from app.models import EmailAccount
from app.services import importer, mail


def _lead(api, **kw):
    r = api.post("/api/leads", json={"name": "Jane Prospect", **kw})
    assert r.status_code == 201, r.text
    return r.json()


# ------------------------------------------------------------------ import: detection and mapping

HUBSPOT_EXPORT = (
    "Record ID,First Name,Last Name,Email,Phone Number,Company Name,Lead Status,Create Date,Contact owner,"
    "Original Source\n"
    "101,Anna,Berg,anna@berg.fi,+358 40 111 2233,Berg Oy,New,2026-11-02 10:15,closer@test.io,Organic Search\n"
    "102,Lars,Holm,lars@holm.se,+46 70 222 3344,Holm AB,In Progress,2026-11-03 09:00,,Paid Social\n"
)


def test_analyze_maps_hubspot_export_headers():
    rows = importer.read_pasted(HUBSPOT_EXPORT)
    cols = {c["header"]: c["field"] for c in importer.analyze(rows, [])}
    assert cols["First Name"] == "first_name" and cols["Last Name"] == "last_name"
    assert cols["Phone Number"] == "phone" and cols["Company Name"] == "company"
    assert cols["Lead Status"] == "status" and cols["Create Date"] == "created_at"
    assert cols["Contact owner"] == "closer" and cols["Original Source"] == "source"
    assert cols["Record ID"] == "skip"


def test_analyze_detects_columns_by_their_values():
    rows = importer.read_pasted(
        "Col A\tCol B\tCol C\tCol D\n"
        "Mia\tmia@x.io\t+358 40 123 4567\tlinkedin.com/in/mia\n"
        "Leo\tleo@y.io\t040 765 4321\thttps://www.linkedin.com/in/leo\n"
    )
    by = {c["header"]: (c["field"], c["method"]) for c in importer.analyze(rows, [])}
    assert by["Col B"] == ("email", "values")
    assert by["Col C"] == ("phone", "values")
    assert by["Col D"] == ("linkedin_url", "values")


def test_pipedrive_prefixes_and_custom_fields():
    rows = importer.read_pasted("Person - Name,Person - Email,Deal - Value,Budget\nAva,ava@z.io,\"3,500\",high\n")
    cols = {c["header"]: c["field"] for c in importer.analyze(rows, [{"key": "budget", "label": "Budget"}])}
    assert cols == {"Person - Name": "name", "Person - Email": "email", "Deal - Value": "deal_value",
                    "Budget": "custom:budget"}


def test_import_paste_with_user_mapping_and_first_last_names(as_user, team):
    m = as_user("manager")
    as_user("admin").patch("/api/settings", json={"custom_fields": [{"key": "budget", "label": "Budget",
                                                                     "type": "number", "options": []}]})
    text = HUBSPOT_EXPORT.replace("Original Source", "Budget").replace("Organic Search", "1200").replace(
        "Paid Social", "900")
    preview = m.post("/api/import?dry_run=true", data={"text": text}).json()
    assert preview["source"] == "paste" and preview["ready"] == 2
    mapping = {c["header"]: c["field"] for c in preview["columns"]}
    assert mapping["Budget"] == "custom:budget"
    mapping["Company Name"] = "skip"  # user chooses not to import a column
    r = m.post("/api/import?dry_run=false", data={"text": text, "mapping": json.dumps(mapping)}).json()
    assert r["created"] == 2
    leads = {ld["name"]: ld for ld in m.get("/api/leads").json()}
    anna = leads["Anna Berg"]
    assert anna["company"] is None and anna["custom_fields"]["budget"] == 1200.0
    assert anna["closer_id"] == team["closer"].id and anna["created_at"].startswith("2026-11-02T10:15")
    assert leads["Lars Holm"]["status"] == "follow_up"  # "In Progress" understood


def test_import_rejects_bad_mapping(as_user):
    m = as_user("manager")
    text = "Name,Email\nA,a@a.io\n"
    r = m.post("/api/import?dry_run=true", data={"text": text, "mapping": json.dumps({"Name": "email",
                                                                                       "Email": "email"})})
    assert any("same field" in e["message"] for e in r.json()["errors"])
    r = m.post("/api/import?dry_run=true", data={"text": text, "mapping": "not json"})
    assert r.status_code == 422


def test_google_sheet_link_validation():
    url = importer.google_sheet_csv_url("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit#gid=42")
    assert url == "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/export?format=csv&gid=42"
    for bad in ["http://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz",
                "https://evil.example.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz",
                "https://docs.google.com.evil.io/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz",
                "file:///etc/passwd"]:
        with pytest.raises(importer.ImportSourceError):
            importer.google_sheet_csv_url(bad)


def test_import_requires_a_source(as_user):
    assert as_user("manager").post("/api/import?dry_run=true", data={}).status_code == 422


# ------------------------------------------------------------------ LinkedIn

def test_linkedin_url_and_activity(as_user):
    api = as_user("setter")
    assert api.post("/api/leads", json={"name": "X", "linkedin_url": "javascript:alert(1)"}).status_code == 422
    lead = _lead(api, linkedin_url="https://www.linkedin.com/in/jane", source="LinkedIn")
    assert lead["linkedin_url"] == "https://www.linkedin.com/in/jane"
    r = api.post(f"/api/leads/{lead['id']}/activities", json={"kind": "linkedin", "body": "Connection note"}).json()
    assert r["activities"][0]["kind"] == "linkedin" and r["last_touch_at"]
    assert "LinkedIn" in api.get("/api/settings").json()["sources"]


# ------------------------------------------------------------------ connectors

@pytest.fixture
def keys(monkeypatch):
    from app.config import get_settings

    s = get_settings()
    monkeypatch.setattr(s, "secret_key", "x" * 40)
    monkeypatch.setattr(s, "google_client_id", "client-123.apps.googleusercontent.com")
    monkeypatch.setattr(s, "google_client_secret", "shh")
    return s


class FakeResp:
    def __init__(self, status=200, data=None):
        self.status_code, self._data = status, data or {}

    def json(self):
        return self._data


def _id_token(email):
    import base64

    payload = base64.urlsafe_b64encode(json.dumps({"email": email, "email_verified": True}).encode()).decode()
    return f"h.{payload.rstrip('=')}.s"


def test_connectors_need_keys(as_user):
    st = as_user("closer").get("/api/connectors").json()
    assert st["gmail_available"] is False and st["account"] is None
    assert as_user("closer").post("/api/connectors/gmail/start").status_code == 400


def test_gmail_connect_send_and_disconnect(as_user, keys, monkeypatch, db, team):
    api = as_user("closer")
    url = api.post("/api/connectors/gmail/start").json()["url"]
    assert "gmail.send" in url and "access_type=offline" in url and "client-123" in url
    state = url.split("state=")[1].split("&")[0]

    calls = []

    def fake_post(u, **kw):
        calls.append(u)
        if u == mail.GOOGLE_TOKEN_URL and kw["data"]["grant_type"] == "authorization_code":
            scope = "openid email https://www.googleapis.com/auth/gmail.send"
            return FakeResp(200, {"refresh_token": "refresh-abc", "scope": scope,
                                  "id_token": _id_token("carl@gmail.com")})
        if u == mail.GOOGLE_TOKEN_URL:
            return FakeResp(200, {"access_token": "access-xyz"})
        if u == mail.GMAIL_SEND_URL:
            assert kw["headers"]["Authorization"] == "Bearer access-xyz" and kw["json"]["raw"]
            return FakeResp(200, {"id": "m1"})
        return FakeResp(200)

    monkeypatch.setattr(mail.httpx, "post", fake_post)
    # wrong state is refused
    r = api.c.get("/api/connectors/gmail/callback?code=abc&state=forged", follow_redirects=False)
    assert "error=" in r.headers["location"]
    r = api.c.get(f"/api/connectors/gmail/callback?code=abc&state={state}", follow_redirects=False)
    assert r.headers["location"] == "/connectors?connected=gmail"
    acct = db.query(EmailAccount).filter(EmailAccount.user_id == team["closer"].id).one()
    assert acct.email == "carl@gmail.com" and "refresh-abc" not in acct.secret_enc  # encrypted at rest
    assert api.get("/api/connectors").json()["account"]["provider"] == "gmail"

    lead = _lead(as_user("manager"), closer_id=team["closer"].id, email="jane@example.com")
    r = api.post(f"/api/leads/{lead['id']}/email", json={"subject": "Hello", "body": "Hi Jane"})
    assert r.status_code == 200, r.text
    act = r.json()["activities"][0]
    assert act["kind"] == "email" and "Subject: Hello" in act["body"] and r.json()["last_touch_at"]
    assert mail.GMAIL_SEND_URL in calls

    # header injection is blocked
    bad = {"subject": "Hi\nBcc: x@y.z", "body": "b"}
    assert api.post(f"/api/leads/{lead['id']}/email", json=bad).status_code == 422
    # someone else's lead is invisible
    other = _lead(as_user("manager"), email="x@example.com")
    assert api.post(f"/api/leads/{other['id']}/email", json={"subject": "s", "body": "b"}).status_code == 404

    assert api.delete("/api/connectors/email").status_code == 204
    assert api.get("/api/connectors").json()["account"] is None
    assert mail.GOOGLE_REVOKE_URL in calls


def test_smtp_connect_and_send(as_user, keys, monkeypatch, team):
    sent = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=None, **kw):
            self.host = host

        def starttls(self, context=None):
            pass

        def login(self, u, p):
            if p != "app-password":
                raise smtplib.SMTPAuthenticationError(535, b"bad")

        def send_message(self, msg):
            sent.append(msg)

        def quit(self):
            pass

    monkeypatch.setattr(mail.smtplib, "SMTP", FakeSMTP)
    api = as_user("setter")
    body = {"host": "smtp.office365.com", "port": 587, "security": "starttls", "username": "sam@firm.com",
            "password": "wrong", "from_email": "sam@firm.com", "from_name": "Sam"}
    assert api.post("/api/connectors/smtp", json=body).status_code == 400
    body["password"] = "app-password"
    assert api.post("/api/connectors/smtp", json=body).status_code == 200
    lead = _lead(api, email="lead@example.com")
    r = api.post(f"/api/leads/{lead['id']}/email", json={"subject": "Quick question", "body": "Hi!"})
    assert r.status_code == 200
    assert sent[0]["To"] == "lead@example.com" and sent[0]["From"] == "Sam <sam@firm.com>"
    assert "password" not in json.dumps(api.get("/api/connectors").json()).lower().replace("app_password", "")


def test_email_needs_connection_and_address(as_user, keys):
    api = as_user("setter")
    no_email = _lead(api)
    assert api.post(f"/api/leads/{no_email['id']}/email", json={"subject": "s", "body": "b"}).status_code == 422
    lead = _lead(api, email="a@b.io")
    r = api.post(f"/api/leads/{lead['id']}/email", json={"subject": "s", "body": "b"})
    assert r.status_code == 400 and "Connect your email" in r.json()["detail"]


def test_email_templates_setting(as_user):
    admin = as_user("admin")
    assert len(admin.get("/api/settings").json()["email_templates"]) == 3
    r = admin.patch("/api/settings", json={"email_templates": [{"name": "T", "subject": "S", "body": "B"}]})
    assert r.status_code == 200 and r.json()["email_templates"][0]["name"] == "T"


def test_placeholder_secret_key_is_refused(as_user, monkeypatch):
    """Copying .env.example without changing SECRET_KEY must not encrypt with a public key."""
    monkeypatch.setattr(get_settings(), "secret_key", "change-me-to-at-least-32-random-characters")
    assert as_user("closer").get("/api/connectors").json()["encryption_ready"] is False
    with pytest.raises(mail.MailError):
        mail.encrypt("secret")
