# Security policy

ClientHarbour stores customer contact details and revenue data, so security and privacy are part of the design, not an add-on.

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Use GitHub's private reporting instead: **Security → Report a vulnerability** on this repository. Include steps to reproduce and the version or commit you tested. You'll get a reply within 7 days.

## What protects your data

**Your server, your data**
- Self-hosted. No telemetry, analytics, third-party fonts or CDNs.
- The database has no published port; only the API container can reach it.
- AI is off by default. With Ollama, nothing leaves the server. With the Claude API, only pasted call notes, or aggregated numbers without names, emails or phones, are sent.

**Email and other connectors**
- Off unless a person connects their own mailbox. Each user can only use their own connection.
- Gmail uses OAuth with only `openid email gmail.send`: ClientHarbour can send but never read mail. The one-time OAuth `state` is stored hashed, expires after 10 minutes, and is tied to the signed-in user.
- Gmail refresh tokens and SMTP passwords are encrypted at rest (Fernet, AES-128-CBC with HMAC-SHA256) with a key derived from `SECRET_KEY`. They are never returned by the API or logged. The `.env.example` placeholder key is refused.
- Disconnecting deletes the stored secret and revokes the Gmail grant at Google.
- Subjects and Cc are validated against header injection. Sending is limited to 100 emails per user per hour, and every send is audit logged and saved on the lead's timeline.
- Google Sheets import only fetches `docs.google.com` links (and Google's own download host on redirect), with a 5 MB cap. Nothing is stored except the imported leads.
- LinkedIn is integrated by profile links and logged activity only. No LinkedIn credentials are ever requested.

**Accounts and sessions**
- Passwords hashed with Argon2id, minimum 10 characters.
- Server-side sessions: random 32-byte tokens, stored only as SHA-256 hashes, in `HttpOnly`, `Secure`, `SameSite=Lax` cookies, expiring after 12 hours.
- CSRF protection on every write (double-submit token checked against the session).
- Login rate limiting per IP and per email, and identical errors for unknown emails and wrong passwords.
- Changing a password, changing a role or deactivating a user ends their sessions immediately.

**Access control**
- Roles (Admin, Manager, Setter, Closer) are enforced on the server for every request.
- Reps can only see and change their own leads and see their own commission. Other leads return 404.
- Only managers can record refunds, change commission % or delete leads. Only admins manage users and settings.

**Input and output**
- Every request body and query is validated with Pydantic. All database access goes through the ORM with bound parameters.
- CSV exports escape cells starting with `=`, `+`, `-` or `@` to block spreadsheet formula injection.
- Uploads: `.csv`, `.tsv` and `.xlsx` only, 5 MB limit (6 MB at the proxy), parsed and discarded.
- AI output is treated as untrusted. Only known values are accepted and nothing is saved without a person applying it.
- React escapes all rendered text. No raw HTML rendering is used.

**Transport and browser**
- Automatic HTTPS with HSTS through Caddy.
- Strict Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, restrictive `Permissions-Policy`.
- API docs are disabled in production.

**Accountability and GDPR**
- Audit log of logins (including failures), logouts, user changes, settings changes, imports, exports, payments, AI use, lead deletion and data exports, with IP addresses.
- Per-lead data export (JSON) and permanent erase of a lead with all its meetings, payments and notes.

**Supply chain**
- Dependabot for Python, npm, Docker and GitHub Actions.
- CI runs `pip-audit` and `npm audit` on every push.

## Operator responsibilities

Self-hosting means some security is in your hands:

- Keep `COOKIE_SECURE=true` and `APP_ENV=production` on any server.
- Use a long random `POSTGRES_PASSWORD` and `SECRET_KEY`, and keep `.env` private (`chmod 600 .env`; `scripts/setup.sh` does both). Anyone with `SECRET_KEY` and a database copy can decrypt saved email connections.
- Allow only ports 22, 80 and 443 in the firewall.
- Back up the database, encrypt backups, and test a restore.
- Update regularly: `git pull && docker compose up -d --build`.
- Give every person their own account and deactivate leavers the same day.

## Known limitations

- The login rate limiter is in memory. Running several API replicas needs a shared store such as Redis.
- There is no two-factor authentication yet. Put the app behind a VPN or an identity-aware proxy if you need it today.
