from datetime import UTC, date, datetime, time, timedelta


def utcnow() -> datetime:
    """Naive UTC 'now'. All datetimes in the DB are naive UTC."""
    return datetime.now(UTC).replace(tzinfo=None, microsecond=0)


def to_naive_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is not None:
        value = value.astimezone(UTC).replace(tzinfo=None)
    return value


def day_start(d: date) -> datetime:
    return datetime.combine(d, time.min)


def day_end_exclusive(d: date) -> datetime:
    return datetime.combine(d + timedelta(days=1), time.min)


def month_bounds(d: date) -> tuple[date, date]:
    """First and last day of the month containing d."""
    first = d.replace(day=1)
    nxt = (first.replace(day=28) + timedelta(days=4)).replace(day=1)
    return first, nxt - timedelta(days=1)
