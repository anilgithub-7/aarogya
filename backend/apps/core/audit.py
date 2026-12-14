"""Audit helper. Call it from services, where the intent of a change is known."""

from __future__ import annotations

import logging
from typing import Any

from django.contrib.contenttypes.models import ContentType

from .logging import request_id_var
from .models import AuditLog

logger = logging.getLogger("aarogya.audit")


def record(
    *,
    verb: str,
    target: Any | None = None,
    actor=None,
    description: str = "",
    changes: dict | None = None,
    metadata: dict | None = None,
    request=None,
) -> AuditLog | None:
    """
    Write one audit row. Never raises: a failure to audit must not fail the
    clinical action it describes, but it must be loud in the logs.
    """
    try:
        if actor is None and request is not None:
            candidate = getattr(request, "user", None)
            actor = candidate if getattr(candidate, "is_authenticated", False) else None

        entry = AuditLog(
            actor=actor,
            actor_label=str(actor) if actor else "system",
            verb=verb,
            description=description[:255],
            changes=changes or {},
            metadata=metadata or {},
            request_id=request_id_var.get(),
        )
        if target is not None:
            entry.content_type = ContentType.objects.get_for_model(target.__class__)
            entry.object_id = str(target.pk)
            entry.target_label = str(target)[:255]
        if request is not None:
            entry.ip_address = client_ip(request)
            entry.user_agent = request.META.get("HTTP_USER_AGENT", "")[:300]
        entry.save()
        return entry
    except Exception:  # pragma: no cover - defensive
        logger.exception("Failed to write audit entry for verb=%s", verb)
        return None


def diff(before: dict, after: dict) -> dict:
    """Field-level before/after map, skipping unchanged keys."""
    out: dict[str, list] = {}
    for key, new_value in after.items():
        old_value = before.get(key)
        if old_value != new_value:
            out[key] = [_safe(old_value), _safe(new_value)]
    return out


def _safe(value):
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def client_ip(request) -> str | None:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")
