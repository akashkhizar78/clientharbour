# Architecture

## Overview

```mermaid
flowchart TB
    subgraph Docker Compose
        web["web: Caddy<br/>serves the React build<br/>TLS + security headers<br/>/api reverse proxy"]
        api["api: FastAPI (uvicorn)<br/>runs migrations on start"]
        db[("db: PostgreSQL 16<br/>no published port")]
        ollama["ollama (profile: ai)<br/>optional local model"]
    end
    user["Browser / phone"] -->|HTTPS 443| web
    web -->|http, internal network| api
    api --> db
    api -.-> ollama
    api -.->|opt-in only| anthropic["Claude API"]
```

The browser only ever talks to one origin. Caddy serves the static frontend and forwards `/api/*` to FastAPI, so session cookies are first-party and CORS is never needed in production.

## Backend layers

```
api/        HTTP only: parse input, check permissions, call a service, return output
services/   Business rules and calculations (pure functions over a DB session)
core/       Cross-cutting: password hashing, sessions, CSRF, role guards, rate limit, audit
models.py   Tables
schemas.py  Request and response shapes (Pydantic)
```

**Why calculate on request instead of storing totals?** Every metric is derived from four sources of truth (lead cards, meetings, payments, daily activity). Nothing can drift out of sync, a formula fix applies to all history at once, and the formulas read like the definitions in [METRICS.md](METRICS.md). A team of 5 to 50 reps produces a few thousand leads a year, which Python aggregates in milliseconds. If a deployment ever outgrows this, the service functions are the single place to swap in SQL aggregates or a cache.

## Data model

```mermaid
erDiagram
    USER ||--o{ LEAD : "sets (setter_id)"
    USER ||--o{ LEAD : "closes (closer_id)"
    USER ||--o{ SESSION : has
    USER ||--o{ SETTER_DAILY : logs
    LEAD ||--o{ MEETING : "booked (history kept)"
    LEAD ||--o{ PAYMENT : "ledger: deposit/payment/refund"
    LEAD ||--o{ ACTIVITY : timeline
    USER ||--o{ AUDIT_LOG : "acted"
    USER ||--o{ GOAL : "rep quota (team quota has no user)"
    GOAL { string month "YYYY-MM" }
    APP_SETTING { string key "JSON value" }
```

Key design choices:

- **Meetings are rows, not fields.** Rescheduling closes the old meeting as "Rescheduled By Us/Them" and books a new one. Show-up rate and booking lag stay honest because history is never overwritten.
- **Money is a ledger.** Deposits, payments and refunds are separate rows. Cash collected, paid-in-full date, days to collect and clawbacks all come from the ledger. Installment plans work without extra fields.
- **Statuses are fixed keys with editable labels.** Metrics depend on Won, Lost and Deposit meaning something specific, so keys are fixed. Teams can still rename the columns.
- **Custom fields are JSON on the lead.** Admins define fields (text, number, date, dropdown) in Settings without migrations.
- **Portable types only.** The same models run on PostgreSQL in production and SQLite in tests.

## Request flow: moving a card to Won

```mermaid
sequenceDiagram
    participant UI as Pipeline (React)
    participant API as POST /api/leads/{id}/move
    participant Rules as services/leads.apply_move
    participant DB as PostgreSQL
    UI->>UI: Drop deal on "Closed Won", dialog asks for the amount
    UI->>API: {status: "won", deal_value: 4200} + X-CSRF-Token
    API->>API: Session cookie valid? CSRF matches? Rep owns lead?
    API->>Rules: apply_move()
    Rules->>Rules: deal value > 0? stamp won_at, infer sale type
    Rules->>DB: update lead, add status_change activity
    API-->>UI: Full lead with derived money, flags, earnings
    UI->>UI: Invalidate pipeline, dashboard, forecast, Home
```

## Home snapshot

`GET /api/home` (`services/home.py`) builds the page people land on, modelled on the home pages of mainstream CRMs: performance against quota with the Most likely forecast, role-specific KPIs compared with the same days last month, open pipeline by deal stage, key deals (largest open amounts), recent activity on visible records and, for managers, a leaderboard. Reps get their own numbers and their own quota; managers get the team view. Today's meetings, deals not contacted yet, follow-ups due and at-risk deals come from `GET /api/my-day`.

## Authentication and sessions

1. `POST /api/auth/login` checks the Argon2id hash. The response is the same for an unknown email and a wrong password, and timing is equalised with a dummy hash.
2. The server creates a random 32-byte session token and a CSRF token, and stores only their SHA-256 hashes.
3. The session goes in an `HttpOnly; SameSite=Lax; Secure` cookie. The CSRF token goes in a readable cookie.
4. The frontend copies the CSRF cookie into an `X-CSRF-Token` header on every write. The server compares hashes in constant time.
5. Logging out, changing a password, changing a role or deactivating a user deletes the sessions in the database, so access ends immediately.

## Authorization

Every lead query goes through `scope_leads()`, which limits setters and closers to leads where they are the setter or the closer. Single-lead lookups return 404 (not 403) for other people's leads, so IDs can't be probed. Dashboard and forecast endpoints force `rep_id` to the signed-in rep. Tests in `backend/tests/test_permissions.py` cover the forbidden cases.

## AI integration

`services/ai.py` talks to either Ollama (`/api/chat`) or the Anthropic Messages API through `httpx`. The provider is chosen by an admin setting, falling back to the `AI_PROVIDER` environment variable. The API key is only read from the environment.

- **Call notes to fields:** the model must reply with JSON. `sanitize_suggestion()` lets through only known statuses, sale types and loss reasons, and caps text length, because model output is untrusted. The UI shows the suggestion; the rep decides what to apply.
- **Weekly insight:** the backend computes this week's and last week's aggregates and sends only those numbers. If AI is off or fails, a rule-based summary is returned instead, so the feature always works.

## Frontend

- **Server state:** TanStack Query. Every lead write returns the full updated lead, which is written into the cache, and dependent views (pipeline, dashboard, forecast, Home) are invalidated.
- **Routing:** React Router. Filters are kept in the URL so views can be bookmarked.
- **Drag and drop:** dnd-kit, with pointer, touch (long-press so scrolling still works) and keyboard sensors.
- **Themes:** every colour is a CSS variable set per theme in `src/index.css` (Ember, Evergreen, Midnight, Aubergine, Nord, Rosé Pine) and exposed to Tailwind as semantic names (`harbour-*`, `app`, `surface`). Switching theme is one `data-theme` attribute on `<html>`; no component changes. The admin picks the team default and each person can override it on their device.
- **Charts:** Recharts. Each theme has its own chart pair, validated for colour-blind separation (CVD ΔE) and chroma. Red is reserved for at-risk warnings in every theme.
- **No external requests:** system fonts and inline SVG icons, so the strict CSP (`default-src 'self'`) holds and nothing leaks to third parties.

## Testing

| Suite | What it proves |
|---|---|
| `test_auth_security.py` | Cookies, CSRF, rate limit, session revocation, headers, docs hidden in production, audit log |
| `test_permissions.py` | Reps can't read or edit others' leads, change commissions, record refunds, or reach admin endpoints |
| `test_leads.py` | Stage rules, payment ledger maths, reschedule history, flags, import and duplicates, CSV injection escaping, AI output sanitising |
| `test_metrics.py` | Every dashboard and forecast number against a hand-calculated dataset |

CI also runs the migrations against PostgreSQL, checks that models and migrations match (`alembic check`), audits dependencies, and builds and smoke-tests the Docker stack.
