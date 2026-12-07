"""Pydantic request and response models. Mirrored in frontend/src/api/types.ts."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.timeutil import to_naive_utc

Role = Literal["admin", "manager", "setter", "closer"]
Status = Literal["new", "proposal", "deposit", "follow_up", "meeting_follow_up", "won", "lost"]
MeetingStatus = Literal["scheduled", "show", "no_show", "rescheduled_us", "rescheduled_them", "cancelled", "dq"]
SaleType = Literal["one_call", "follow_up"]
PaymentKind = Literal["deposit", "payment", "refund"]
TouchKind = Literal["note", "call", "email", "dm", "linkedin"]

Money = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
Pct = Annotated[Decimal, Field(ge=0, le=100, max_digits=5, decimal_places=2)]
ShortStr = Annotated[str, Field(max_length=160)]
LinkedInUrl = Annotated[str, Field(max_length=255, pattern=r"^https://([a-z]{2,3}\.)?linkedin\.com/\S*$")]


class UTCModel(BaseModel):
    """Converts any incoming timezone-aware datetime to naive UTC."""

    @field_validator("*", mode="after")
    @classmethod
    def _utc(cls, v: Any) -> Any:
        return to_naive_utc(v) if isinstance(v, datetime) else v


# ------------------------------------------------------------------ auth & users


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    full_name: str
    role: Role
    is_active: bool
    default_commission_pct: float


class UserBrief(BaseModel):
    id: int
    full_name: str
    role: Role
    is_active: bool


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=120)
    role: Role
    password: str = Field(min_length=10, max_length=256)
    default_commission_pct: Pct = Decimal("0")


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    role: Role | None = None
    is_active: bool | None = None
    default_commission_pct: Pct | None = None
    password: str | None = Field(default=None, min_length=10, max_length=256)


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=256)
    new_password: str = Field(min_length=10, max_length=256)


# ------------------------------------------------------------------ leads


class LeadBase(UTCModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    company: ShortStr | None = None
    email: EmailStr | None = None
    phone: Annotated[str, Field(max_length=50)] | None = None
    linkedin_url: LinkedInUrl | None = None
    source: Annotated[str, Field(max_length=80)] | None = None
    setter_id: int | None = None
    closer_id: int | None = None
    first_contact_at: datetime | None = None
    offer_made: bool | None = None
    sale_type: SaleType | None = None
    loss_reason: Annotated[str, Field(max_length=80)] | None = None
    deal_value: Money | None = None
    setter_commission_pct: Pct | None = None
    closer_commission_pct: Pct | None = None
    custom_fields: dict[str, Any] | None = None

    @field_validator("email", "linkedin_url", mode="before")
    @classmethod
    def _blank_to_none(cls, v: Any) -> Any:
        return None if v == "" else v

    @field_validator("custom_fields")
    @classmethod
    def _small_custom(cls, v: dict | None) -> dict | None:
        if v is not None and (len(v) > 50 or any(len(str(x)) > 1000 for x in v.values())):
            raise ValueError("custom_fields too large")
        return v


class LeadCreate(LeadBase):
    name: str = Field(min_length=1, max_length=160)
    status: Status = "new"
    created_at: datetime | None = None


class LeadUpdate(LeadBase):
    created_at: datetime | None = None


class LeadMove(BaseModel):
    status: Status
    position: int | None = Field(default=None, ge=0)
    loss_reason: Annotated[str, Field(max_length=80)] | None = None
    deal_value: Money | None = None
    sale_type: SaleType | None = None
    deposit_amount: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)] | None = None
    deposit_date: date | None = None


class MeetingBrief(BaseModel):
    id: int
    booked_at: datetime
    scheduled_for: datetime
    status: MeetingStatus
    booking_lag_days: float


class Flags(BaseModel):
    booking_lag: bool
    aging: bool
    deposit_unpaid: bool
    reasons: list[str]


class LeadOut(BaseModel):
    id: int
    name: str
    company: str | None
    email: str | None
    phone: str | None
    linkedin_url: str | None
    source: str | None
    setter_id: int | None
    closer_id: int | None
    setter_name: str | None
    closer_name: str | None
    status: Status
    position: int
    created_at: datetime
    updated_at: datetime
    first_contact_at: datetime | None
    last_touch_at: datetime | None
    won_at: datetime | None
    lost_at: datetime | None
    offer_made: bool | None
    sale_type: SaleType | None
    loss_reason: str | None
    deal_value: float | None
    setter_commission_pct: float | None
    closer_commission_pct: float | None
    custom_fields: dict[str, Any]
    # derived
    meeting: MeetingBrief | None
    meeting_count: int
    deposits: float
    cash_collected: float
    refunds: float
    balance_due: float | None
    paid_in_full_on: date | None
    days_to_collect: int | None
    setter_earnings: float | None
    closer_earnings: float | None
    speed_to_lead_minutes: float | None
    flags: Flags


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    kind: PaymentKind
    amount: float
    paid_on: date
    note: str | None


class ActivityOut(BaseModel):
    id: int
    kind: str
    body: str
    created_at: datetime
    user_name: str | None


class LeadDetail(LeadOut):
    meetings: list[MeetingBrief]
    payments: list[PaymentOut]
    activities: list[ActivityOut]


# ------------------------------------------------------------------ meetings, payments, activities


class MeetingCreate(UTCModel):
    scheduled_for: datetime
    booked_at: datetime | None = None


class MeetingUpdate(UTCModel):
    status: MeetingStatus | None = None
    scheduled_for: datetime | None = None


class Reschedule(UTCModel):
    scheduled_for: datetime
    by: Literal["us", "them"]


class PaymentCreate(BaseModel):
    kind: PaymentKind
    amount: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
    paid_on: date
    note: Annotated[str, Field(max_length=255)] | None = None


class ActivityCreate(BaseModel):
    kind: TouchKind
    body: str = Field(default="", max_length=5000)


# ------------------------------------------------------------------ daily activity, goals, settings


class DailyIn(BaseModel):
    day: date
    dials: int = Field(ge=0, le=10000)
    conversations: int = Field(ge=0, le=10000)
    user_id: int | None = None


class DailyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    user_id: int
    day: date
    dials: int
    conversations: int


class GoalIn(BaseModel):
    month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    amount: Money
    user_id: int | None = None  # None = team quota


class CustomFieldDef(BaseModel):
    key: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    label: str = Field(min_length=1, max_length=60)
    type: Literal["text", "number", "date", "select"] = "text"
    options: list[Annotated[str, Field(max_length=60)]] = Field(default_factory=list, max_length=50)


class EmailTemplate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    subject: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=5000)


Rate = Annotated[float, Field(ge=0, le=1)]
NameList = Annotated[list[Annotated[str, Field(min_length=1, max_length=80)]], Field(min_length=1, max_length=50)]


class SettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    company_name: Annotated[str, Field(min_length=1, max_length=80)] | None = None
    theme: Literal["ember", "evergreen", "midnight", "aubergine", "nord", "rosepine"] | None = None
    currency: Annotated[str, Field(pattern=r"^[A-Z]{3}$")] | None = None
    sources: NameList | None = None
    loss_reasons: NameList | None = None
    status_labels: dict[Status, Annotated[str, Field(min_length=1, max_length=40)]] | None = None
    booking_lag_days: Annotated[int, Field(ge=1, le=90)] | None = None
    aging_days: Annotated[int, Field(ge=1, le=90)] | None = None
    deposit_unpaid_days: Annotated[int, Field(ge=1, le=180)] | None = None
    commission_base: Literal["cash", "deal_value"] | None = None
    default_setter_commission_pct: Annotated[float, Field(ge=0, le=100)] | None = None
    default_closer_commission_pct: Annotated[float, Field(ge=0, le=100)] | None = None
    projection_min_calls: Annotated[int, Field(ge=1, le=1000)] | None = None
    projection_history_days: Annotated[int, Field(ge=7, le=365)] | None = None
    projection_spread_pct: Annotated[int, Field(ge=0, le=90)] | None = None
    default_show_rate: Rate | None = None
    default_offer_rate: Rate | None = None
    default_close_on_offer_rate: Rate | None = None
    default_follow_up_close_rate: Rate | None = None
    default_avg_deal_size: Annotated[float, Field(ge=0, le=10_000_000)] | None = None
    default_upfront_cash_ratio: Rate | None = None
    default_balance_collection_rate: Rate | None = None
    ai_provider: Literal["off", "ollama", "anthropic"] | None = None
    email_templates: Annotated[list[EmailTemplate], Field(max_length=30)] | None = None
    custom_fields: Annotated[list[CustomFieldDef], Field(max_length=30)] | None = None


class NotesIn(BaseModel):
    notes: str = Field(min_length=10, max_length=6000)


# ------------------------------------------------------------------ connectors


NoNewline = Annotated[str, Field(pattern=r"^[^\r\n]*$")]


class SmtpIn(BaseModel):
    host: Annotated[str, Field(min_length=3, max_length=255, pattern=r"^[A-Za-z0-9.-]+$")]
    port: int = Field(ge=1, le=65535)
    security: Literal["starttls", "ssl"]
    username: Annotated[str, Field(min_length=1, max_length=255)]
    password: Annotated[str, Field(min_length=1, max_length=512)]
    from_email: EmailStr
    from_name: Annotated[NoNewline, Field(max_length=120)] | None = None


class EmailSend(BaseModel):
    subject: Annotated[NoNewline, Field(min_length=1, max_length=200)]
    body: str = Field(min_length=1, max_length=20000)
    cc: EmailStr | None = None
