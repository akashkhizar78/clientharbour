# Setup guide

> **Not technical?** Use the step-by-step [Install guide](INSTALL-GUIDE.md) instead. This page is the short version for people comfortable with a terminal.

This guide gets ClientHarbour running in three ways:

1. [On your own computer with Docker](#1-run-locally-with-docker) (about 5 minutes)
2. [On a server with your own domain and HTTPS](#2-deploy-to-a-server-with-https) (about 20 minutes)
3. [For development, without Docker](#3-development-setup)

At the end: [creating users](#creating-users), [turning on AI](#turning-on-ai), [email connectors](#email-connectors), [backups](#backups), [upgrades](#upgrading) and [troubleshooting](#troubleshooting).

---

## 1. Run locally with Docker

**You need:** Docker Desktop (Windows/Mac) or Docker Engine with the Compose plugin (Linux). Check with `docker compose version`.

**Fastest:** `bash scripts/setup.sh` (Windows: `powershell -ExecutionPolicy Bypass -File scripts\setup.ps1`) does every step below for you and never overwrites an existing `.env`.

**By hand:**

```bash
git clone https://github.com/akashkhizar78/clientharbour.git
cd clientharbour
cp .env.example .env
```

Open `.env` and set a database password and a `SECRET_KEY` (encrypts saved email connections; keep it the same forever). Generate them with:

```bash
openssl rand -hex 24   # POSTGRES_PASSWORD
openssl rand -hex 32   # SECRET_KEY
```

Keep these values for local use:

```ini
SITE_ADDRESS=:80
FRONTEND_ORIGIN=http://localhost
COOKIE_SECURE=false
```

Start everything:

```bash
docker compose up -d --build
```

The first build takes a few minutes. The API applies database migrations automatically every time it starts.

Create your admin account (you'll be asked for a password, minimum 10 characters):

```bash
docker compose exec api python -m app.cli create-admin --email you@example.com --name "Your Name"
```

Open **http://localhost** and sign in.

**Optional demo data** (only on a test install, never in production):

```bash
docker compose exec api python -m app.cli seed-demo
```

This creates a demo team and 90 days of realistic leads. Sign in as `admin@demo.clientharbour.app` with password `demo-password-123`. Other demo users: `manager@`, `sam@`, `sofia@` (setters), `carl@`, `chloe@` (closers), all on `demo.clientharbour.app` with the same password.

**Stop:** `docker compose down`. Your data stays in the `db-data` volume. `docker compose down -v` deletes it.

---

## 2. Deploy to a server with HTTPS

Any Linux VPS with 1 GB of RAM works (Hetzner, DigitalOcean, UpCloud and so on). Ollama needs at least 8 GB if you want local AI.

### 2.1 Point your domain at the server

Create a DNS **A record**, e.g. `crm.yourcompany.com`, pointing to the server's IP address.

### 2.2 Prepare the server

```bash
# Ubuntu/Debian
sudo apt update && sudo apt install -y git
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # log out and back in afterwards

# Firewall: only SSH and web traffic
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
```

### 2.3 Configure and start

```bash
git clone https://github.com/akashkhizar78/clientharbour.git
cd clientharbour
cp .env.example .env
nano .env
```

```ini
POSTGRES_PASSWORD=<output of: openssl rand -hex 24>
SITE_ADDRESS=crm.yourcompany.com
FRONTEND_ORIGIN=https://crm.yourcompany.com
COOKIE_SECURE=true
APP_ENV=production
```

```bash
docker compose up -d --build
docker compose exec api python -m app.cli create-admin --email you@yourcompany.com --name "Your Name"
```

Caddy gets a free Let's Encrypt certificate automatically on first visit. Open `https://crm.yourcompany.com`.

### 2.4 Production checklist

- [ ] `COOKIE_SECURE=true` and `APP_ENV=production` (this also hides `/api/docs`)
- [ ] A long random `POSTGRES_PASSWORD`, and `.env` readable only by you: `chmod 600 .env`
- [ ] Firewall allows only 22, 80, 443. The database port is never published.
- [ ] Automatic backups set up (below) and one restore tested
- [ ] Demo data not loaded
- [ ] Each team member has their own account (no shared logins)

---

## 3. Development setup

**You need:** Python 3.12+, Node.js 22+, and PostgreSQL 16 (or use SQLite for quick work).

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt

# SQLite is the default for development. For PostgreSQL:
# export DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/clientharbour

alembic upgrade head
python -m app.cli create-admin --email you@example.com --name "You"
python -m app.cli seed-demo        # optional

COOKIE_SECURE=false APP_ENV=development uvicorn app.main:app --reload
```

The API runs on http://localhost:8000. Interactive API docs are at http://localhost:8000/api/docs (development only).

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to the backend, so cookies work without CORS setup.

### Checks before you commit

```bash
cd backend && ruff check . && pytest -q
cd frontend && npm run typecheck && npm run build
```

### Changing the database

1. Edit `backend/app/models.py`
2. `alembic revision --autogenerate -m "describe the change"`
3. Read the generated file in `backend/alembic/versions/` and fix anything wrong
4. `alembic upgrade head`

---

## Creating users

Admins add team members in **Settings → Team**. Give each person a temporary password privately and ask them to change it under their name (bottom left) → **Your account**.

| Role | Can do |
|---|---|
| Admin | Everything, including users, settings, audit log, GDPR export |
| Manager | All leads and numbers, team and rep quotas, refunds, deleting leads |
| Setter | Own leads (as setter), own numbers, quota and commission, activities |
| Closer | Own leads (as closer), own numbers, quota and commission |

Deactivating a user signs them out immediately. Their leads and history are kept.

## Turning on AI

AI is **off** by default. Two options:

**Ollama (fully private, runs on your server)**

```bash
# in .env
AI_PROVIDER=ollama
OLLAMA_MODEL=llama3.2

docker compose --profile ai up -d --build
docker compose exec ollama ollama pull llama3.2
```

**Claude API (better quality; call notes are sent to Anthropic)**

```bash
# in .env
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-haiku-5-5

docker compose up -d
```

An admin can also switch the provider in **Settings → AI**. The API key itself only ever lives in `.env`.

What gets sent:
- **Call notes to fields**: the notes the rep pastes. Nothing is saved until the rep clicks Apply.
- **Weekly insight**: aggregated numbers only (counts, rates, totals). No names, emails or phone numbers.

## Email connectors

Each user connects their own mailbox in **Connectors**. Nothing is needed on the server except a real `SECRET_KEY` (32+ characters, not the placeholder). Tokens and SMTP passwords are encrypted with a key derived from it.

**SMTP (works everywhere):** users enter their provider's SMTP server and an app password. Presets exist for Gmail (`smtp.gmail.com:587`), Outlook / Microsoft 365 (`smtp.office365.com:587`) and Zoho.

**"Connect Gmail" button (OAuth):**

1. In Google Cloud Console create a project, enable the **Gmail API**, and configure **Google Auth Platform**. For a Google Workspace domain choose audience **Internal**. External apps left in Testing lose access after 7 days, so personal Gmail users are better off with SMTP.
2. Under **Data Access** add the `https://www.googleapis.com/auth/gmail.send` scope.
3. Create a **Web application** OAuth client with this authorised redirect URI: `<FRONTEND_ORIGIN>/api/connectors/gmail/callback` (also shown on the Connectors page).
4. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then `docker compose up -d`.

ClientHarbour requests `openid email gmail.send` only, stores just the refresh token (encrypted), and revokes it at Google when the user disconnects. Sends are limited to 100 per user per hour. Step-by-step screenshots-in-words: [Install guide, Part 8](INSTALL-GUIDE.md#part-8-connect-email-gmail-outlook-or-any-mailbox).

## Backups

The database is the only thing to back up.

```bash
# Backup
docker compose exec -T db pg_dump -U clientharbour clientharbour | gzip > backup-$(date +%F).sql.gz

# Restore into an empty database
gunzip -c backup-2026-12-01.sql.gz | docker compose exec -T db psql -U clientharbour clientharbour
```

Nightly backup with cron (`crontab -e`), keeping 14 days:

```cron
0 2 * * * cd /home/you/clientharbour && docker compose exec -T db pg_dump -U clientharbour clientharbour | gzip > backups/$(date +\%F).sql.gz && find backups -mtime +14 -delete
```

Copy backups off the server too (e.g. to object storage), and keep them encrypted. They contain customer data.

## Upgrading

```bash
cd clientharbour
git pull
docker compose up -d --build
```

Migrations run automatically when the API starts. Take a backup first.

## Troubleshooting

| Problem | Fix |
|---|---|
| Sign in works, then every page says "Not signed in" | You're on plain `http://` with `COOKIE_SECURE=true`. Use HTTPS, or set `COOKIE_SECURE=false` for local use. |
| "CSRF token missing or invalid" | Sign out and in again. If it persists, make sure the frontend and `/api` are served from the same domain (Caddy does this). |
| "Too many attempts" | Five failed logins in 5 minutes for that email or IP. Wait 5 minutes. |
| No HTTPS certificate | Check that DNS points to the server and ports 80 and 443 are open. Run `docker compose logs web`. |
| AI says it is turned off | Check `AI_PROVIDER` in `.env`, and for Claude that `ANTHROPIC_API_KEY` is set. Restart with `docker compose up -d`. |
| Import rows say the name is missing | On the Match columns step, map a column to Lead name, First name or Email. |
| Connectors says email is switched off | Set a random `SECRET_KEY` (32+ characters) in `.env`, then `docker compose up -d`. |
| Google says `redirect_uri_mismatch` | The OAuth client's redirect URI must equal `<FRONTEND_ORIGIN>/api/connectors/gmail/callback` exactly. |
| Port 80 is already in use | Set `HTTP_PORT=8080` and `FRONTEND_ORIGIN=http://localhost:8080` in `.env`. |
| See logs | `docker compose logs -f api` |
