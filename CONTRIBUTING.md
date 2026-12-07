# Contributing

Thanks for helping improve ClientHarbour.

## Getting started

1. Fork the repo and follow [docs/SETUP.md](docs/SETUP.md#3-development-setup) to run it locally.
2. Read [CLAUDE.md](CLAUDE.md). It holds the project rules (data model, security requirements, conventions) for humans and AI assistants alike.
3. Create a branch: `git checkout -b feature/short-description`.

## Before opening a pull request

```bash
cd backend && ruff check . && pytest -q
cd frontend && npm run typecheck && npm run build
```

Your PR should:

- Keep routers thin and put logic in `backend/app/services/`
- Add tests for new behaviour, including a "forbidden" test for any new endpoint
- Update [docs/METRICS.md](docs/METRICS.md) and its numeric test if you change a formula
- Add an Alembic migration for model changes, checked by hand
- Keep UI copy plain and short, without em or en dashes

## Reporting bugs and ideas

Open an issue with what you expected, what happened, and steps to reproduce. For security problems, follow [SECURITY.md](SECURITY.md) instead.
