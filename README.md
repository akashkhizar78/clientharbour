<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/wordmark-dark.png" />
  <img src="docs/brand/wordmark-light.png" width="360" alt="ClientHarbour" />
</picture>

**A self-hosted sales tracker CRM for setter and closer teams.**
Move your pipeline off spreadsheets, keep your data on your own server, and see which deals are at risk before they slip.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

<img src="docs/screenshots/home.png" alt="ClientHarbour Home: quota attainment, forecast, KPIs, pipeline by stage, at-risk deals and key deals" width="100%" />

</div>

## Why this exists

Small sales teams can't justify paying for a CRM seat for every rep, so they run on Excel. Excel can't tell you that a deposit has sat unpaid for 16 days, or that meetings booked more than 4 days out keep no-showing.

ClientHarbour is a free, open-source alternative you run yourself:

- **One input, everything else is calculated.** Reps update lead cards. Every metric, commission, red flag and forecast comes from those cards.
- **Built for the setter/closer model.** Speed to lead, booking lag, show-up rate, offer rate, win rate on offers, 1-call vs follow-up sales, commissions net of clawbacks.
- **Private by default.** Self-hosted, AI off by default, no tracking, no third-party fonts or CDNs.
- **Customisable.** Rename deal stages, edit lead sources and closed lost reasons, set at-risk rules and quotas, and add your own fields, all without code.

## Features

| | |
|---|---|
| **Home** | A profile snapshot when you sign in: quota attainment ring, Most likely forecast and on-track status, role-based KPIs compared with last month, pipeline by stage, today's meetings, deals that need attention, at-risk deals, key deals, recent activity, path to quota and (for managers) a leaderboard. |
| **Pipeline** | Drag deals between New, Proposal, Deposit, Follow-Up Ongoing, Meeting Follow-Up, Closed Won and Closed Lost. Closed Lost asks for a closed lost reason, Closed Won for the amount, Deposit for the deposit. |
| **Lead drawer** | Contact, dates, call outcome, money, custom fields, meeting history, payment ledger, timeline, email, and AI assist in one panel. One-click Email, Call and LinkedIn buttons. |
| **Email from the CRM** | Each rep connects their own inbox on the Connectors page: **Connect Gmail** (Google sign-in, send-only permission) or any mailbox over SMTP with an app password (Gmail, Outlook, Zoho...). Pick a template, and every sent email is logged on the lead's timeline. |
| **LinkedIn** | Save a lead's LinkedIn profile, open it in one click, log LinkedIn messages as activity, and track LinkedIn as a lead source. |
| **Leads** | Every lead in a sortable, filterable list view, with one-click CSV export. |
| **Dashboard** | Setter, closer and revenue metrics, filterable by rep, lead source and date range. |
| **Forecast** | End-of-month revenue and cash as Commit, Most likely and Best case, against quota, with every input shown. |
| **Quotas** | A monthly team quota plus individual quotas for each setter and closer. |
| **At-risk deals** | Flags for booking lag over 4 days, follow-ups not contacted for 7+ days, and deposits unpaid after 14+ days. All thresholds are configurable. |
| **Activities** | Setters log calls/DMs and conversations in about 10 seconds a day. |
| **Import** | Four ways in: upload CSV/Excel, copy and paste from a spreadsheet, a Google Sheets link, or add one lead. Columns are matched automatically, like HubSpot: by name (including HubSpot, Salesforce and Pipedrive export names) and, for unclear names, by the values inside (emails, phones, LinkedIn links, dates). You review every match before anything is saved, and duplicates are skipped. |
| **Roles** | Admin, Manager, Setter, Closer. Reps only ever see their own leads and commissions. |
| **Themes** | Six colour themes: Ember (default), Evergreen, Midnight and Aubergine, original palettes inspired by leading CRMs, plus the open-source Nord and Rosé Pine. Admins set the team default and each person can pick their own. |
| **Familiar CRM language** | Deal stages, Closed Won / Closed Lost, Amount, Closed lost reason, Last contacted, Quota, Win rate and Commit / Most likely / Best case, so people coming from HubSpot or Salesforce feel at home. |
| **AI assist (optional)** | Paste call notes and get suggested fields and a next step. A weekly insight explains what changed. Runs locally with Ollama, or through the Claude API. |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/board.png" alt="Pipeline board" /></td>
<td width="50%"><img src="docs/screenshots/lead-drawer.png" alt="Lead drawer" /></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/dashboard.png" alt="Dashboard" /></td>
<td width="50%"><img src="docs/screenshots/forecast.png" alt="Forecast" /><br/><img src="docs/screenshots/quotas.png" alt="Team and rep quotas" /></td>
</tr>
</table>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/import-mapping.png" alt="Import: columns matched automatically" /></td>
<td width="50%"><img src="docs/screenshots/lead-email.png" alt="Emailing a lead from a template" /></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/connectors.png" alt="Connectors: Gmail, SMTP, LinkedIn, Google Sheets" /></td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/themes.png" alt="The six colour themes" width="100%" /></p>

<p align="center">
<img src="docs/screenshots/mobile-home.png" width="24%" alt="Home on mobile" />
<img src="docs/screenshots/mobile-board.png" width="24%" alt="Board on mobile" />
<img src="docs/screenshots/mobile-activity.png" width="24%" alt="Daily activity on mobile" />
</p>

## Quick start (Docker)

**New to all this?** Follow the step-by-step **[Install guide](docs/INSTALL-GUIDE.md)**. It assumes no technical knowledge and covers Mac and Windows, from installing Docker to backups.

You need [Docker](https://docs.docker.com/get-docker/) with Compose.

```bash
git clone https://github.com/akashkhizar78/clientharbour.git
cd clientharbour
bash scripts/setup.sh        # Windows: powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

The setup script creates `.env` with a random database password and `SECRET_KEY`, starts the stack, waits until it's healthy, and creates your admin account (or demo data). Open **http://localhost** and sign in.

Want sample data to explore? Run `docker compose exec api python -m app.cli seed-demo`, then sign in as `admin@demo.clientharbour.app` with password `demo-password-123`. Only do this on a test install.

**Technical guide:** [docs/SETUP.md](docs/SETUP.md) covers local development, deploying to a server with HTTPS, backups, upgrades and turning on AI.

## How it works

```mermaid
flowchart LR
    Browser["Browser<br/>React + TypeScript"] -->|HTTPS| Caddy["Caddy<br/>static files, TLS,<br/>security headers"]
    Caddy -->|/api| API["FastAPI<br/>auth, rules, metrics,<br/>forecast"]
    API --> DB[("PostgreSQL")]
    API -.->|optional, local| Ollama["Ollama"]
    API -.->|optional, opt-in| Claude["Claude API"]
    API -.->|optional, per user| Mail["Gmail API / SMTP<br/>send only"]
    API -.->|import only| Sheets["Google Sheets<br/>CSV export"]
```

Reps write to **lead cards**, **meetings** (one row per booking, so reschedules keep their history), a **payment ledger** (deposits, payments, refunds) and **activities**. The backend calculates everything else on request. Nothing is entered twice.

- [Architecture](docs/ARCHITECTURE.md): components, data model, request flow, design decisions
- [Metric definitions](docs/METRICS.md): every formula, in plain words
- [API](docs/API.md): endpoints and auth
- [Security](SECURITY.md): what protects your data, and how to report a problem

## Security and privacy

- Argon2id password hashing, server-side sessions in HttpOnly cookies, CSRF tokens on every write
- Login rate limiting, and the same error for a wrong email or a wrong password
- Role checks on every endpoint, enforced on the server (and tested)
- Strict security headers and Content-Security-Policy; the database is never exposed outside Docker
- Audit log of logins, exports, imports, deletions and settings changes
- GDPR tools: per-lead data export and permanent erase
- Email connections are encrypted at rest with a key from your `.env`. Gmail asks only for send permission (it can't read your inbox), and disconnecting revokes the grant at Google. Sending is rate limited.
- AI is off by default. With Ollama nothing leaves your server. With the Claude API only call notes, or numbers with no names, are sent.

## Tech stack

**Backend:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pydantic 2, argon2-cffi
**Frontend:** React 18, TypeScript, Vite, Tailwind CSS 4 (CSS-variable themes), TanStack Query, dnd-kit, Recharts
**Infra:** PostgreSQL 16, Caddy 2, Docker Compose, GitHub Actions, Dependabot

## Development

```bash
# Backend (http://localhost:8000)
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
python -m app.cli create-admin --email you@example.com --name "You"
COOKIE_SECURE=false APP_ENV=development uvicorn app.main:app --reload

# Frontend (http://localhost:5173, proxies /api to the backend)
cd frontend
npm install
npm run dev
```

Tests and checks: `pytest -q` and `ruff check .` in `backend/`, plus `npm run typecheck` and `npm run build` in `frontend/`. CI runs all of them, applies the migrations to a real PostgreSQL, audits dependencies, and builds and smoke-tests the Docker images.

Building with an AI coding assistant? Start with [CLAUDE.md](CLAUDE.md). It holds the project rules, data model, security requirements and definition of done.

## Roadmap

- Daily email digest of red flags
- Two-way email sync (log replies automatically)
- Google Calendar sync for meetings
- Webhook intake for new leads (forms, ads)
- Multi-currency deals

## Credits

Ember, Evergreen and Midnight are original palettes inspired by the colour moods of HubSpot, Pipedrive and Salesforce; they do not reuse those brands' colours. Nord and Rosé Pine are adapted from [Nord](https://github.com/nordtheme/nord) and [Rosé Pine](https://github.com/rose-pine/rose-pine-palette) (MIT). Chart colours in every theme are checked for colour-blind separation. ClientHarbour is not affiliated with any of these companies.

## License

[MIT](LICENSE). Built by [Akash Khizar](https://github.com/akashkhizar78).
