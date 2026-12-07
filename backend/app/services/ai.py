"""Optional AI features. Off by default.

Privacy rules (see CLAUDE.md section 5):
- ollama: everything stays on your server.
- anthropic: only the call notes (feature A) or aggregated numbers with no
  names, emails or phone numbers (feature C) are sent.
- Suggestions are returned to the user for review. Nothing is saved automatically.
"""

from __future__ import annotations

import json
import re
from datetime import timedelta

import httpx
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import MEETING_STATUSES, SALE_TYPES
from app.services import metrics
from app.timeutil import utcnow


class AIUnavailable(Exception):
    pass


def provider(cfg: dict) -> str:
    s = get_settings()
    p = cfg.get("ai_provider") or s.ai_provider
    if p == "anthropic" and not s.anthropic_api_key:
        return "off"
    return p if p in ("ollama", "anthropic") else "off"


def provider_info(cfg: dict) -> dict:
    p = provider(cfg)
    s = get_settings()
    return {
        "provider": p,
        "model": {"ollama": s.ollama_model, "anthropic": s.anthropic_model}.get(p),
        "leaves_server": p == "anthropic",
        "anthropic_key_configured": bool(s.anthropic_api_key),
    }


def _chat(cfg: dict, system: str, user: str, want_json: bool) -> str:
    p = provider(cfg)
    s = get_settings()
    try:
        if p == "ollama":
            body = {
                "model": s.ollama_model,
                "stream": False,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            }
            if want_json:
                body["format"] = "json"
            r = httpx.post(f"{s.ollama_url.rstrip('/')}/api/chat", json=body, timeout=120)
            r.raise_for_status()
            return r.json()["message"]["content"]
        if p == "anthropic":
            r = httpx.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": s.anthropic_api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": s.anthropic_model,
                    "max_tokens": 800,
                    "system": system,
                    "messages": [{"role": "user", "content": user}],
                },
                timeout=60,
            )
            r.raise_for_status()
            return "".join(part.get("text", "") for part in r.json().get("content", []))
    except (httpx.HTTPError, KeyError, ValueError) as e:
        raise AIUnavailable(f"AI provider error: {type(e).__name__}") from e
    raise AIUnavailable("AI is turned off. An admin can enable it in Settings.")


# ------------------------------------------------------------ Feature A: notes to fields

NOTES_SYSTEM = """You read a sales rep's call notes and fill in CRM fields.
Reply with one JSON object only, no prose, using exactly these keys:
- "summary": 1-2 sentence summary of the call
- "meeting_status": one of {meeting_statuses} or null
- "offer_made": true, false or null
- "sale_type": one of {sale_types} or null (only if the prospect bought)
- "outcome": one of "won", "lost", "follow_up", "deposit" or null
- "loss_reason": one of {loss_reasons} or null (only if lost)
- "next_step": a short concrete next action for the rep
Use null when the notes do not say. Never invent amounts or dates."""


def parse_notes(cfg: dict, notes: str) -> dict:
    system = NOTES_SYSTEM.format(
        meeting_statuses=", ".join(MEETING_STATUSES),
        sale_types=", ".join(SALE_TYPES),
        loss_reasons=", ".join(cfg["loss_reasons"]),
    )
    raw = _chat(cfg, system, f"Call notes:\n{notes[:6000]}", want_json=True)
    match = re.search(r"\{.*\}", raw, re.S)
    try:
        data = json.loads(match.group(0) if match else raw)
    except (json.JSONDecodeError, AttributeError):
        raise AIUnavailable("The AI reply could not be read. Try again.") from None
    return sanitize_suggestion(data, cfg)


def sanitize_suggestion(data: dict, cfg: dict) -> dict:
    """Only allow known values through. The model's output is untrusted."""

    def pick(key, allowed):
        v = data.get(key)
        return v if v in allowed else None

    offer = data.get("offer_made")
    return {
        "summary": str(data.get("summary") or "")[:600],
        "meeting_status": pick("meeting_status", MEETING_STATUSES),
        "offer_made": offer if isinstance(offer, bool) else None,
        "sale_type": pick("sale_type", SALE_TYPES),
        "outcome": pick("outcome", ("won", "lost", "follow_up", "deposit")),
        "loss_reason": pick("loss_reason", cfg["loss_reasons"]),
        "next_step": str(data.get("next_step") or "")[:300],
    }


# ------------------------------------------------------------ Feature C: weekly insight


def _pct(v):
    return "n/a" if v is None else f"{v * 100:.0f}%"


def weekly_numbers(db: Session, cfg: dict, rep_id: int | None, source: str | None) -> dict:
    today = utcnow().date()
    this_week = metrics.Filters(today - timedelta(days=6), today, rep_id, source)
    last_week = metrics.Filters(today - timedelta(days=13), today - timedelta(days=7), rep_id, source)

    def snapshot(f: metrics.Filters) -> dict:
        d = metrics.dashboard(db, f, cfg)
        s, c, m = d["setters"]["total"], d["closers"]["total"], d["money"]
        by_source = {}
        for src in cfg["sources"]:
            sf = metrics.Filters(f.date_from, f.date_to, rep_id, src)
            leads = metrics.load_leads(db, sf)
            sb = metrics.setter_block(db, leads, sf, None)
            if sb["calls_scheduled"]:
                by_source[src] = {"calls_scheduled": sb["calls_scheduled"], "no_shows": sb["no_shows"]}
        return {
            "calls_scheduled": s["calls_scheduled"],
            "calls_taken": s["calls_taken"],
            "show_up_rate": s["show_up_rate"],
            "no_shows": s["no_shows"],
            "speed_to_lead_minutes": s["speed_to_lead_minutes"],
            "booking_lag_days": s["booking_lag_days"],
            "offer_rate": c["offer_rate"],
            "close_rate": c["close_rate"],
            "sales": c["sales"],
            "revenue": m["revenue_generated"],
            "cash_collected": m["cash_collected"],
            "refunds": m["refunds_total"],
            "follow_up_aging": d["closers"]["follow_up_aging"],
            "loss_reasons": d["loss_reasons"],
            "by_source": by_source,
        }

    return {"this_week": snapshot(this_week), "last_week": snapshot(last_week)}


def rule_based_insight(nums: dict, cfg: dict) -> list[str]:
    """Plain observations without any AI. Used when AI is off or fails."""
    t, p = nums["this_week"], nums["last_week"]
    out = [
        f"{t['sales']} sales and {t['revenue']:,.0f} {cfg['currency']} revenue this week "
        f"(last week: {p['sales']} sales, {p['revenue']:,.0f}).",
        f"Show-up rate {_pct(t['show_up_rate'])} vs {_pct(p['show_up_rate'])} last week; "
        f"close rate {_pct(t['close_rate'])} vs {_pct(p['close_rate'])}.",
    ]
    if t["booking_lag_days"] and t["booking_lag_days"] > cfg["booking_lag_days"]:
        out.append(
            f"Average booking lag is {t['booking_lag_days']:.1f} days, above your "
            f"{cfg['booking_lag_days']}-day limit. Longer lags usually mean more no-shows."
        )
    if t["follow_up_aging"]:
        out.append(f"{t['follow_up_aging']} follow-up deals have had no touch in {cfg['aging_days']}+ days.")
    if t["loss_reasons"]:
        top = t["loss_reasons"][0]
        out.append(f"Top loss reason this week: {top['reason']} ({top['count']}).")
    if t["refunds"]:
        out.append(f"Refunds this week: {t['refunds']:,.0f} {cfg['currency']}.")
    return out


INSIGHT_SYSTEM = """You are a sales operations analyst. You get this week's and last week's numbers
for a setter/closer sales team as JSON (rates are 0-1 fractions, null means not enough data).
Write 3 to 5 short bullet points in plain English: what changed, the most likely leak, and one
concrete action for the manager. Mention numbers. No intro, no headings, no em dashes."""


def weekly_insight(db: Session, cfg: dict, rep_id: int | None, source: str | None) -> dict:
    nums = weekly_numbers(db, cfg, rep_id, source)
    fallback = rule_based_insight(nums, cfg)
    if provider(cfg) == "off":
        return {"provider": "off", "bullets": fallback, "numbers": nums}
    try:
        text = _chat(cfg, INSIGHT_SYSTEM, json.dumps(nums), want_json=False)
    except AIUnavailable as e:
        return {"provider": provider(cfg), "bullets": fallback, "numbers": nums, "error": str(e)}
    bullets = [re.sub(r"^\s*[-*•\d.)]+\s*", "", ln).strip() for ln in text.splitlines()]
    bullets = [b for b in bullets if b][:6] or fallback
    return {"provider": provider(cfg), "bullets": bullets, "numbers": nums}
