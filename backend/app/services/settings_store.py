"""App-level settings stored in the DB, with defaults. Secrets never live here."""

from copy import deepcopy
from typing import Any

from sqlalchemy.orm import Session

from app.models import AppSetting

DEFAULTS: dict[str, Any] = {
    "company_name": "ClientHarbour",
    "theme": "ember",  # default colour theme; each user can pick their own on their device
    "currency": "EUR",
    "sources": ["Instagram", "Facebook Ads", "LinkedIn", "YouTube", "Referral", "Website", "Cold Outreach"],
    "loss_reasons": ["Price", "Timing", "Partner/Spouse", "Competitor", "Ghosted", "Not Qualified"],
    "status_labels": {
        "new": "New",
        "proposal": "Proposal",
        "deposit": "Deposit",
        "follow_up": "Follow-Up Ongoing",
        "meeting_follow_up": "Meeting Follow-Up",
        "won": "Closed Won",
        "lost": "Closed Lost",
    },
    # Red-flag thresholds (days)
    "booking_lag_days": 4,
    "aging_days": 7,
    "deposit_unpaid_days": 14,
    # Commission base: "cash" (cash collected) or "deal_value"
    "commission_base": "cash",
    "default_setter_commission_pct": 5,
    "default_closer_commission_pct": 10,
    # Projection defaults, used until there is enough history
    "projection_min_calls": 20,
    "projection_history_days": 90,
    "projection_spread_pct": 20,
    "default_show_rate": 0.7,
    "default_offer_rate": 0.7,
    "default_close_on_offer_rate": 0.35,
    "default_follow_up_close_rate": 0.2,
    "default_avg_deal_size": 3000,
    "default_upfront_cash_ratio": 0.5,
    "default_balance_collection_rate": 0.3,
    # AI: provider choice is a setting; keys and URLs come from the environment
    "ai_provider": None,  # None means "use the environment default"
    # Email templates. Placeholders: {{first_name}} {{name}} {{company}} {{amount}} {{sender_name}}
    "email_templates": [
        {
            "name": "Follow-up after call",
            "subject": "Great speaking with you, {{first_name}}",
            "body": "Hi {{first_name}},\n\nThanks for your time today. As promised, here is a quick summary of "
            "what we discussed and the next step.\n\nWould you like to go ahead? Just reply to this email.\n\n"
            "Best,\n{{sender_name}}",
        },
        {
            "name": "Meeting reminder",
            "subject": "Reminder: our call",
            "body": "Hi {{first_name}},\n\nA quick reminder about our call. If the time no longer works, reply "
            "and I'll find a new slot.\n\nSee you soon,\n{{sender_name}}",
        },
        {
            "name": "Balance reminder",
            "subject": "Next step for {{company}}",
            "body": "Hi {{first_name}},\n\nThanks again for your deposit. The remaining balance of your "
            "{{amount}} plan is now due. Reply if you have any questions.\n\nBest,\n{{sender_name}}",
        },
    ],
    # Extra fields teams can add to every lead card
    "custom_fields": [],  # [{"key": "budget", "label": "Budget", "type": "text|number|date|select", "options": []}]
}

EDITABLE_KEYS = set(DEFAULTS)


def get_all(db: Session) -> dict[str, Any]:
    values = deepcopy(DEFAULTS)
    for row in db.query(AppSetting).all():
        if row.key in values:
            values[row.key] = row.value
    return values


def get(db: Session, key: str) -> Any:
    row = db.get(AppSetting, key)
    return deepcopy(DEFAULTS[key]) if row is None else row.value


def set_many(db: Session, updates: dict[str, Any]) -> None:
    for key, value in updates.items():
        if key not in EDITABLE_KEYS:
            continue
        row = db.get(AppSetting, key)
        if row is None:
            db.add(AppSetting(key=key, value=value))
        else:
            row.value = value
