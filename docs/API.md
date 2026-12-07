# API reference

The full interactive reference (OpenAPI/Swagger) is at **`/api/docs`** when `APP_ENV=development`. It is switched off in production on purpose.

## Authentication

All endpoints except `/api/auth/login` and `/api/health` need a session cookie, which you get by signing in.

```bash
# Sign in, store cookies
curl -c jar.txt -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"..."}' http://localhost:8000/api/auth/login

# Reads need only the cookie
curl -b jar.txt http://localhost:8000/api/leads

# Writes also need the CSRF token from the ch_csrf cookie
CSRF=$(grep ch_csrf jar.txt | awk '{print $7}')
curl -b jar.txt -H "X-CSRF-Token: $CSRF" -H "Content-Type: application/json" \
  -d '{"name":"Jane Example","source":"Referral"}' http://localhost:8000/api/leads
```

Errors use FastAPI's format: `{"detail": "message"}`, or a list of field errors for validation problems (status 422).

## Endpoints

| Method | Path | Who | What |
|---|---|---|---|
| POST | `/api/auth/login` | anyone | Sign in (rate limited) |
| POST | `/api/auth/logout` | signed in | Sign out and revoke the session |
| GET | `/api/auth/me` | signed in | Current user |
| POST | `/api/auth/password` | signed in | Change password (signs out other devices) |
| GET | `/api/users` | signed in | Names and roles, for dropdowns |
| GET | `/api/users/full` | admin | Users with email and commission |
| POST, PATCH | `/api/users`, `/api/users/{id}` | admin | Create or update a user |
| GET | `/api/users/audit` | admin | Latest 300 audit entries |
| GET | `/api/leads` | signed in | List. Filters: `status`, `source`, `rep_id`, `q`, `flagged`, `board`, `date_from`, `date_to` |
| POST | `/api/leads` | signed in | Create (setters/closers are assigned to themselves) |
| GET, PATCH | `/api/leads/{id}` | owner or manager | Read or update a lead |
| POST | `/api/leads/{id}/move` | owner or manager | Change status with stage rules (`loss_reason`, `deal_value`, `sale_type`, `deposit_amount`, `deposit_date`, `position`) |
| DELETE | `/api/leads/{id}` | admin, manager | Permanent erase, including history |
| GET | `/api/leads/{id}/gdpr-export` | admin | Everything stored about a lead |
| POST | `/api/leads/{id}/meetings` | owner or manager | Book a meeting |
| PATCH, DELETE | `/api/meetings/{id}` | owner or manager | Set status or time, or delete |
| POST | `/api/meetings/{id}/reschedule` | owner or manager | Close as rescheduled (`by`: us/them) and book a new one |
| POST | `/api/leads/{id}/payments` | owner or manager | Add deposit or payment (refunds: managers only) |
| DELETE | `/api/payments/{id}` | admin, manager | Remove a payment |
| POST | `/api/leads/{id}/activities` | owner or manager | Log call, DM, email, LinkedIn or note (updates Last contacted) |
| GET, PUT | `/api/daily` | signed in | Setter daily dials and conversations |
| GET | `/api/dashboard` | signed in | All metrics. `date_from`, `date_to`, `rep_id`, `source` |
| GET | `/api/forecast` | signed in | End-of-month forecast. `rep_id`, `source` |
| GET | `/api/home` | signed in | Home snapshot: performance vs quota, forecast, KPIs vs last month, pipeline by stage, key deals, recent activity, leaderboard (managers). `tz_offset` in minutes |
| GET | `/api/my-day` | signed in | Today's meetings, not contacted, follow-ups due, at-risk deals. `tz_offset` in minutes |
| GET, PUT, DELETE | `/api/goals` | read: team + own (reps), all (managers); write: admin, manager | Monthly quotas. `user_id` omitted = team quota, otherwise that setter's or closer's quota |
| GET, PATCH | `/api/settings` | read: all, write: admin | App settings |
| GET | `/api/import/fields` | signed in | Fields a column can be mapped to, including custom fields (`custom:<key>`) |
| POST | `/api/import?dry_run=true` | signed in | Preview or import. Multipart, one source: `file` (CSV/XLSX/TSV), `text` (pasted rows) or `sheet_url` (Google Sheets link). Optional `mapping`: JSON object of column header to field key, or `"skip"`. The response lists each column with its matched `field`, the `method` (`name` or `values`) and sample values |
| GET | `/api/connectors` | signed in | Your email connection, and whether Gmail is configured on this server |
| POST | `/api/connectors/gmail/start` | signed in | Returns the Google sign-in `url` (send-only scope) |
| GET | `/api/connectors/gmail/callback` | browser redirect | Google returns here; checks the one-time `state` and your session, then redirects to `/connectors` |
| POST | `/api/connectors/smtp` | signed in | Connect a mailbox over SMTP (`host`, `port`, `security`: `starttls`/`ssl`, `username`, `password`, `from_email`, `from_name`). The login is tested first |
| DELETE | `/api/connectors/email` | signed in | Disconnect (revokes the Gmail grant) |
| POST | `/api/connectors/email/test` | signed in | Send yourself a test email |
| POST | `/api/leads/{id}/email` | owner or manager | Send an email to the lead (`subject`, `body`, optional `cc`) and log it on the timeline. 100 per hour per user |
| GET | `/api/export/leads.csv` | signed in | CSV of the leads you can see |
| GET | `/api/ai/status` | signed in | Active AI provider |
| POST | `/api/leads/{id}/ai/parse-notes` | owner or manager | Suggest fields from call notes |
| GET | `/api/ai/weekly-insight` | signed in | Week-over-week insight |
| GET | `/api/health` | anyone | Liveness check |

"Owner" means the user is the lead's setter or closer.
