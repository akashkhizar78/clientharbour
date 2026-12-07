# CLAUDE.md

Guidelines for Claude (and any human contributor) working on **ClientHarbour**, a self-hosted sales tracker CRM for setter and closer sales teams. Read this file fully before changing code.

## 1. What this product is

ClientHarbour replaces the spreadsheets that small sales teams use to track leads. A team runs it on its own server, so no lead data is sent to a third party.

Core rule: **nothing is entered twice.** Reps fill in lead cards (on the Pipeline board or in the lead drawer). Every metric, flag, commission and forecast is calculated from that card data, the meetings and payments attached to each lead, and the setters' daily activity numbers.

Main screens:

| Screen | Purpose |
|---|---|
| Home | Profile snapshot: quota attainment, forecast, role KPIs vs last month, pipeline by stage, today's meetings, needs attention, at-risk deals, key deals, recent activity, leaderboard |
| Pipeline | Drag-and-drop board of deals by deal stage (main input) |
| Leads | Filterable, sortable list view of every lead |
| Dashboard | Setter, closer and money metrics, filterable by rep, source and date range |
| Forecast | End-of-month revenue and cash projection (Commit, Most likely, Best case) |
| Activities | Setter daily input: calls/DMs and conversations |
| Import | File, paste or Google Sheets link; automatic column matching (by name, then by values) the user can change; preview; duplicate check |
| Connectors | Each user connects their own mailbox (Gmail OAuth or SMTP) to email leads; LinkedIn and Google Sheets are built in |
| Settings | Admin: users, lead sources, closed lost reasons, at-risk rules, quotas, theme, AI. Managers: quotas |

## 2. Tech stack (do not swap without discussion)

- **Backend:** Python 3.12+, FastAPI, SQLAlchemy 2 (typed ORM), Alembic, Pydantic v2, argon2-cffi, httpx
- **Database:** PostgreSQL 16 in production. Tests run on SQLite, so all models must stay portable: use generic types only (`String`, `Integer`, `Numeric`, `DateTime`, `Boolean`, `JSON`, `Text`, `Date`). No Postgres-only types and no native DB enums; enums are stored as strings and validated in Pydantic.
- **Frontend:** React 18, TypeScript (strict), Vite, Tailwind CSS 4, React Router 7, TanStack Query, dnd-kit (drag and drop), Recharts
- **Infra:** Docker Compose (db, api, web), Caddy (static files, reverse proxy, automatic HTTPS), optional Ollama container for local AI
- **CI:** GitHub Actions (ruff, pytest, TypeScript check, production build, dependency audit), Dependabot

## 3. Repository layout

```
backend/
  app/
    main.py            FastAPI app factory, security headers, CORS, router registration
    config.py          Settings from environment (pydantic-settings)
    db.py              Engine, session, Base
    models.py          SQLAlchemy models
    schemas.py         Pydantic request/response models
    timeutil.py        UTC helpers
    core/              security.py (hashing, sessions, CSRF), deps.py (auth + role guards),
                       ratelimit.py, audit.py
    services/          Pure business logic: lead_calc.py, metrics.py, projection.py, home.py, leads.py,
                       importer.py, mail.py, ai.py, settings_store.py
    api/               Thin routers: auth, users, leads (+ meetings, payments, activities), connectors (+ lead email),
                       insights (home, dashboard, forecast, my day, daily input, quotas, AI), admin (settings, import, export)
    cli.py             create-admin, seed-demo
  alembic/             Migrations
  tests/               pytest (auth/security, permissions, leads, metrics, home and quotas)
frontend/
  src/
    api/               client.ts (fetch + CSRF), hooks.ts (TanStack Query), types.ts
    components/        Layout, LeadDrawer, EmailComposer, MoveDialog, QuickAdd, Filters, DateRange, Icon, drawer, ui
    pages/             One file per screen
    lib/               format.ts, theme.ts (themes, legacy names, chart colours)
  deploy/Caddyfile     Static files, /api proxy, HTTPS, security headers
  public/              favicon.svg (master logo), PNG icons, site.webmanifest
scripts/               setup.sh (Mac/Linux), setup.ps1 (Windows): create .env, start, first account
docs/                  INSTALL-GUIDE (non-technical), SETUP, METRICS, ARCHITECTURE, API, brand, screenshots
```

Rules:
- Routers stay thin. Calculations live in `services/` as plain functions that take a session and filters and return dataclasses or dicts. This keeps them testable.
- Every metric formula must match `docs/METRICS.md`. If you change a formula, update that file and its test in the same commit.

## 4. Data model

- `User`: email, full name, role (`admin`, `manager`, `setter`, `closer`), password hash, active flag, default commission %.
- `Session`: hashed session token, hashed CSRF token, user, expiry. Sessions are server side so they can be revoked.
- `Lead`: contact fields (including `linkedin_url`, https linkedin.com only), source, setter, closer, status, timestamps (`created_at`, `first_contact_at`, `won_at`, `lost_at`, `last_touch_at`), `offer_made`, `sale_type`, `loss_reason`, `deal_value`, `setter_commission_pct`, `closer_commission_pct`, `custom_fields` (JSON).
- `Meeting`: one row per booking. `booked_at`, `scheduled_for`, `status` (`scheduled`, `show`, `no_show`, `rescheduled_us`, `rescheduled_them`, `cancelled`, `dq`). A reschedule closes the old meeting with a rescheduled status and creates a new one. Never overwrite meeting history.
- `Payment`: ledger rows per lead with `kind` (`deposit`, `payment`, `refund`), positive `amount`, `paid_on`. Cash Collected, Deposit Amount, Refunds, Date Paid In Full and Days to Collect are derived from this ledger, never stored.
- `Activity`: timeline entries (`note`, `call`, `email`, `dm`, `linkedin`, `status_change`, `ai`). Logging a `call`, `email`, `dm`, `linkedin` or `note` updates `Lead.last_touch_at` automatically. Sending an email from the CRM creates an `email` activity.
- `EmailAccount`: one per user. `provider` (`gmail`, `smtp`), sender email, `secret_enc` (Fernet-encrypted refresh token or SMTP password), SMTP host/port/security/username, `last_used_at`, `last_error`.
- `OAuthState`: hashed one-time OAuth `state`, user, created_at. Valid 10 minutes, deleted on use.
- `SetterDaily`: one row per setter per day: dials/DMs sent, conversations.
- `Goal`: monthly revenue quota (`month` as `YYYY-MM`). `user_id` NULL is the team quota, otherwise a rep's quota. Unique per month and user.
- `AppSetting`: key/value JSON (sources, loss reasons, thresholds, currency, commission base, AI provider, projection defaults, custom field definitions).
- `AuditLog`: who did what, when, from which IP.

Lead statuses (fixed keys, labels can be renamed in Settings): `new`, `proposal`, `deposit`, `follow_up`, `meeting_follow_up`, `won`, `lost`.

Stage change rules (enforced in the backend, prompted in the UI):
- Moving to `lost` requires `loss_reason`.
- Moving to `won` requires `deal_value > 0`. `won_at` is stamped. If `sale_type` is empty it is set to `one_call` when the lead has exactly one `show` meeting, otherwise `follow_up`.
- Moving to `deposit` requires at least one deposit payment, or a deposit amount in the move request (which creates the payment).
- Leaving `won` or `lost` clears `won_at` / `lost_at`.

## 5. Security and privacy rules (non-negotiable)

1. Passwords: Argon2id via argon2-cffi. Minimum 10 characters. Never log or return a password or hash.
2. Sessions: random 32-byte token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` when `COOKIE_SECURE=true`). Only the SHA-256 hash is stored. Default lifetime 12 hours.
3. CSRF: double submit. Login returns a CSRF token in a readable cookie; every non-GET request must send it in `X-CSRF-Token`. The server compares against the hash stored on the session.
4. Rate limit login attempts per IP and per email (in-memory sliding window; document that a multi-instance deploy needs Redis).
5. Authorization is checked in the backend on every request, never only in the UI. Setters and closers can only see and edit leads where they are the setter or closer, and only their own commissions. Admin manages users and settings. Manager sees everything and sets quotas.
6. Input validation with Pydantic on every endpoint. Use the ORM or bound parameters only; no string-built SQL.
7. Security headers on every response: CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`. CORS limited to `FRONTEND_ORIGIN`.
8. CSV export escapes cells that start with `=`, `+`, `-`, `@` (spreadsheet formula injection).
9. Uploads: CSV/XLSX only, max 5 MB (Caddy also caps request bodies at 6 MB). Files are parsed and discarded, never stored.
10. Secrets come from environment variables (`.env`, never committed). `.env.example` holds placeholders only.
11. OpenAPI docs (`/api/docs`) are only enabled when `APP_ENV=development`.
12. Audit log entries for login, logout, failed login, user changes, settings changes, imports, exports, lead deletes and GDPR erasure.
13. GDPR: per-lead JSON export and hard erase (lead plus meetings, payments, activities), admin only, audit logged.
14. AI is **off by default**. With `ollama`, nothing leaves the server. With `anthropic`, only the data needed for the request is sent: call notes for note parsing, and aggregated numbers (no names, emails or phones) for weekly insights. The UI must say which provider is active before the user sends notes.
15. AI suggestions are never saved automatically. The user reviews and applies them.
16. Connectors: each user connects only their own mailbox. Gmail requests `openid email gmail.send` only (never read scopes). Refresh tokens and SMTP passwords are encrypted with a key derived from `SECRET_KEY` (32+ chars, placeholder refused), never returned or logged, and revoked/deleted on disconnect. Subjects and Cc are validated against header injection; sending is rate limited (100/hour/user) and audit logged.
17. Import from a URL only fetches Google Sheets hosts (`docs.google.com`, `*.googleusercontent.com` on redirect) with redirects followed by hand and a 5 MB cap. Never fetch arbitrary URLs from user input.

## 6. Metrics

All formulas are defined in `docs/METRICS.md` and implemented in `backend/app/services/metrics.py`. Key definitions:
- A **deal won** is a lead in `won` (Closed Won). **Closed won revenue** = sum of `deal_value` (Amount) of deals won.
- **Calls Scheduled** = meetings scheduled in range. **Calls Taken** = meetings with status `show`.
- **Win rate** = deals won / calls taken. **Show-Up Rate** = shows / (shows + no-shows + cancels). Rescheduled meetings are excluded because they are rebooked.
- **Declines** = leads with an offer made that ended `lost` (prospect turned the offer down).
- **Earnings** per rep = (commission base minus refunds) × rep commission %. Commission base is Cash Collected by default (setting `commission_base`: `cash` or `deal_value`).
- At-risk rules: booking lag over `booking_lag_days` (4), follow-up not contacted for `aging_days` (7), deposit not paid in full after `deposit_unpaid_days` (14). All configurable.
- Division by zero returns `null`, shown as "n/a" in the UI, never 0%.

## 6b. Terminology (match HubSpot and Salesforce)

Use the words people already know from mainstream CRMs, in UI copy, CSV headers and docs:

| Use | Not |
|---|---|
| Home | My Day |
| Pipeline (board of deals by deal stage) | Board, Kanban |
| Leads (list view) | Lead Log |
| Activities, Log activity | Daily activity, Log touch |
| Deal stage | Status, column |
| Closed Won / Closed Lost | Won / Lost |
| Amount | Deal value, Total deal value |
| Closed lost reason | Loss reason |
| Lead source | Source |
| Create date | Date created |
| Last contacted | Last touch |
| Quota, Quota attainment | Goal, Goal completion |
| Win rate | Close rate |
| Commit / Most likely / Best case | Worst / Expected / Best |
| At-risk deals | Leaks, red flags |

Setter/closer terms (speed to lead, booking lag, show-up rate, 1-call sale, DQ) stay: they are the standard language of that sales model. Internal keys (`won`, `lost`, `deal_value`, `/api/goals`) do not change.

## 7. Coding conventions

- Python: type hints everywhere, `ruff` clean, functions small, no business logic in routers.
- Money: `Decimal` in the DB (`Numeric(12, 2)`), converted to float only at the API edge.
- Times: store naive UTC datetimes. The API accepts ISO 8601 (with or without offset) and converts to UTC. The frontend displays local time.
- TypeScript: `strict` on, no `any` unless commented why. API types live in `src/api/types.ts` and mirror `schemas.py`.
- UI: mobile first, minimum tap target 40px, every form usable with one thumb. Red (`text-red-600` / `bg-red-50`) is reserved for at-risk warnings.
- Colours come from themes. Use the semantic Tailwind colours (`harbour-50..900` for the accent, `bg-app`, `bg-surface`, `sidebar`, `hero`), never hard-coded hex in components. Themes (Ember default, Evergreen, Midnight, Aubergine, Nord, Rose Pine) live in `frontend/src/index.css` as CSS variables; charts read `--chart-1` / `--chart-2` through `useChartColors()`. A new theme must pass the colour-blind check for its chart pair.
- Desktop: use the width. Forms that sit next to data go in a two-column grid (`lg:grid-cols-[400px_1fr]`), not a narrow card on an empty page.
- No em dashes or en dashes in UI copy or docs.

## 8. Commands

```bash
# Backend
cd backend
pip install -r requirements-dev.txt
alembic upgrade head
python -m app.cli create-admin --email you@example.com --name "Your Name"
python -m app.cli seed-demo        # optional demo data
uvicorn app.main:app --reload
pytest -q
ruff check .

# Frontend
cd frontend
npm install
npm run dev        # proxies /api to localhost:8000
npm run typecheck
npm run build

# Everything
docker compose up -d --build
docker compose --profile ai up -d   # also starts Ollama
```

## 9. Definition of done for any change

1. Backend tests pass and cover new logic (metrics changes need a numeric test).
2. `ruff check`, `npm run typecheck` and `npm run build` pass.
3. Permissions checked for every new endpoint, with a test for the forbidden case.
4. New settings have a default and are documented.
5. Docs updated (`docs/METRICS.md`, `docs/SETUP.md`, README) where behavior changed.
6. A migration is added for every model change (`alembic revision --autogenerate`), reviewed by hand.
