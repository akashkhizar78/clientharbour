<div align="center">

<img src="frontend/public/favicon.svg" width="64" alt="ClientHarbour logo" />

# ClientHarbour

**A self-hosted sales tracker CRM for setter and closer teams.**
Move your pipeline off spreadsheets, keep your data on your own server, and see where revenue is leaking.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

<img src="docs/screenshots/board.png" alt="ClientHarbour Kanban board with red leak flags" width="100%" />

</div>

## Why this exists

Small sales teams can't justify paying for a CRM seat for every rep, so they run on Excel. Excel can't tell you that a deposit has sat unpaid for 16 days, or that meetings booked more than 4 days out keep no-showing.

ClientHarbour is a free, open-source alternative you run yourself:

- **One input, everything else is calculated.** Reps update lead cards. Every metric, commission, red flag and forecast comes from those cards.
- **Built for the setter/closer model.** Speed to lead, booking lag, show-up rate, offer rate, close rate on offers, 1-call vs follow-up sales, commissions net of clawbacks.
- **Private by default.** Self-hosted, AI off by default, no tracking, no third-party fonts or CDNs.
- **Customisable.** Rename stages, edit sources and loss reasons, set red-flag thresholds, and add your own fields, all without code.

## Features

| | |
|---|---|
| **Kanban board** | Drag cards between New, Proposal, Deposit, Follow-Up Ongoing, Meeting Follow-Up, Won and Lost. Moving to Lost asks for a loss reason, Won asks for the deal value, Deposit asks for the amount. |
| **Lead drawer** | Contact, dates, call outcome, money, custom fields, meeting history, payment ledger, timeline, and AI assist in one panel. |
| **Lead Log** | Every lead in a sortable, filterable table, with one-click CSV export. |
| **Dashboard** | Setter, closer and money metrics, filterable by rep, source and date range. |
| **Forecast** | End-of-month revenue and cash in best, expected and worst cases, with every input shown. |
| **My Day** | Each rep's meetings today, uncontacted leads, follow-ups due and leaks. |
| **Leak detection** | Red flags for booking lag over 4 days, follow-ups untouched for 7+ days, and deposits unpaid after 14+ days. All thresholds are configurable. |
| **Daily activity** | Setters log dials/DMs and conversations in about 10 seconds a day. |
| **Import** | Bring leads in from CSV or Excel, with column matching, a preview and duplicate detection. |
| **Roles** | Admin, Manager, Setter, Closer. Reps only ever see their own leads and commissions. |
| **Themes** | Four colour themes based on popular open-source palettes: Harbour (default), Nord, Catppuccin and Rosé Pine. Admins set the team default, and each person can pick their own. |
| **AI assist (optional)** | Paste call notes and get suggested fields and a next step. A weekly insight explains what changed. Runs locally with Ollama, or through the Claude API. |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/dashboard.png" alt="Dashboard" /></td>
<td width="50%"><img src="docs/screenshots/forecast.png" alt="Forecast" /><br/><img src="docs/screenshots/lead-drawer.png" alt="Lead drawer" /></td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/themes.png" alt="The four colour themes" width="100%" /></p>

<p align="center">
<img src="docs/screenshots/mobile-my-day.png" width="24%" alt="My Day on mobile" />
<img src="docs/screenshots/mobile-board.png" width="24%" alt="Board on mobile" />
<img src="docs/screenshots/mobile-activity.png" width="24%" alt="Daily activity on mobile" />
</p>

## Quick start (Docker)

You need [Docker](https://docs.docker.com/get-docker/) with Compose.

```bash
git clone https://github.com/akashkhizar78/clientharbour.git
cd clientharbour
cp .env.example .env
# Edit .env and set POSTGRES_PASSWORD (e.g. the output of: openssl rand -hex 24)

docker compose up -d --build
docker compose exec api python -m app.cli create-admin --email you@example.com --name "Your Name"
```

Open **http://localhost** and sign in.

Want sample data to explore? Run `docker compose exec api python -m app.cli seed-demo`, then sign in as `admin@demo.clientharbour.app` with password `demo-password-123`. Only do this on a test install.

**Full guide:** [docs/SETUP.md](docs/SETUP.md) covers local development, deploying to a server with HTTPS, backups, upgrades and turning on AI.

## How it works

```mermaid
flowchart LR
    Browser["Browser<br/>React + TypeScript"] -->|HTTPS| Caddy["Caddy<br/>static files, TLS,<br/>security headers"]
    Caddy -->|/api| API["FastAPI<br/>auth, rules, metrics,<br/>forecast"]
    API --> DB[("PostgreSQL")]
    API -.->|optional, local| Ollama["Ollama"]
    API -.->|optional, opt-in| Claude["Claude API"]
```

Reps write to **lead cards**, **meetings** (one row per booking, so reschedules keep their history), a **payment ledger** (deposits, payments, refunds) and **daily activity**. The backend calculates everything else on request. Nothing is entered twice.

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
- Google Calendar sync for meetings
- Webhook intake for new leads (forms, ads)
- Multi-currency deals

## Credits

Colour themes are adapted from [Nord](https://github.com/nordtheme/nord), [Catppuccin](https://github.com/catppuccin/palette) and [Rosé Pine](https://github.com/rose-pine/rose-pine-palette), all MIT licensed. Chart colours in every theme are checked for colour-blind separation.

## License

[MIT](LICENSE). Built by [Akash Khizar](https://github.com/akashkhizar78).
