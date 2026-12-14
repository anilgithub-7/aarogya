"""Small shared helpers."""

from __future__ import annotations

import datetime as dt
import secrets
import string

from django.utils import timezone

_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no I/O/0/1: read aloud over a counter


def reference_code(prefix: str, length: int = 6) -> str:
    """Human-speakable reference, e.g. APT-7F3K2Q."""
    body = "".join(secrets.choice(_ALPHABET) for _ in range(length))
    return f"{prefix}-{body}"


def random_password(length: int = 12) -> str:
    pool = string.ascii_letters + string.digits + "!@#$%"
    return "".join(secrets.choice(pool) for _ in range(length))


def combine(date: dt.date, time: dt.time) -> dt.datetime:
    """Local date + time -> aware datetime in the project timezone."""
    naive = dt.datetime.combine(date, time)
    return timezone.make_aware(naive, timezone.get_current_timezone())


def add_minutes(value: dt.time, minutes: int) -> dt.time:
    """Clock arithmetic on a bare time, wrapping at midnight."""
    base = dt.datetime.combine(dt.date(2000, 1, 1), value)
    return (base + dt.timedelta(minutes=minutes)).time()


def minutes_between(start: dt.time, end: dt.time) -> int:
    a = dt.datetime.combine(dt.date(2000, 1, 1), start)
    b = dt.datetime.combine(dt.date(2000, 1, 1), end)
    if b < a:
        b += dt.timedelta(days=1)
    return int((b - a).total_seconds() // 60)


def today() -> dt.date:
    return timezone.localdate()


def now() -> dt.datetime:
    return timezone.now()
