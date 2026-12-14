"""
Domain errors and one consistent error envelope.

Every failure the API returns looks like:
    {"detail": "...", "code": "slug", "field_errors": {"field": ["..."]}}
The frontend has exactly one error shape to render.
"""

from __future__ import annotations

import logging

from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.views import exception_handler as drf_exception_handler

logger = logging.getLogger("aarogya.api")


class DomainError(APIException):
    """Base for rule violations that are the caller's fault, not a bug."""

    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "The request could not be completed."
    default_code = "domain_error"


class InvalidTransition(DomainError):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "That status change is not allowed from the current state."
    default_code = "invalid_transition"


class SlotUnavailable(DomainError):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "That time slot is no longer available."
    default_code = "slot_unavailable"


class DuplicateBooking(DomainError):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "This patient already has an appointment in that slot."
    default_code = "duplicate_booking"


class QueueConflict(DomainError):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "The queue changed while you were acting on it. Reload and retry."
    default_code = "queue_conflict"


class NotCheckedIn(DomainError):
    default_detail = "The patient has not checked in yet."
    default_code = "not_checked_in"


def api_exception_handler(exc, context):
    """Normalise everything DRF, Django, or the database can raise."""
    if isinstance(exc, DjangoValidationError):
        exc = ValidationError(detail=getattr(exc, "message_dict", None) or list(exc.messages))
    elif isinstance(exc, PermissionDenied):
        from rest_framework.exceptions import PermissionDenied as DRFPermissionDenied

        exc = DRFPermissionDenied(str(exc) or None)
    elif isinstance(exc, Http404):
        from rest_framework.exceptions import NotFound

        exc = NotFound()
    elif isinstance(exc, IntegrityError):
        # A unique constraint firing here means two requests raced; the loser is
        # told the slot went, not handed a 500.
        logger.warning("IntegrityError surfaced to API: %s", exc)
        exc = SlotUnavailable(
            "That slot or token was taken by another booking a moment ago. Please pick another."
        )

    response = drf_exception_handler(exc, context)
    if response is None:
        return None

    detail, field_errors = _split(response.data)
    code = getattr(exc, "default_code", None)
    if isinstance(exc, APIException):
        code = getattr(exc, "detail", None)
        code = getattr(code, "code", None) or exc.default_code

    response.data = {
        "detail": detail,
        "code": code or "error",
        "field_errors": field_errors,
    }
    rid = getattr(context.get("request"), "request_id", None)
    if rid:
        response.data["request_id"] = rid
    return response


def _split(data) -> tuple[str, dict]:
    """Pull a human sentence and a field map out of DRF's varied error payloads."""
    if isinstance(data, dict):
        if set(data) == {"detail"}:
            return str(data["detail"]), {}
        field_errors = {k: _as_list(v) for k, v in data.items() if k != "detail"}
        if "detail" in data:
            return str(data["detail"]), field_errors
        non_field = field_errors.pop("non_field_errors", None)
        if non_field:
            return non_field[0], field_errors
        first_key = next(iter(field_errors), None)
        detail = field_errors[first_key][0] if first_key else "Validation failed."
        return detail, field_errors
    if isinstance(data, list) and data:
        return str(data[0]), {}
    return "Request failed.", {}


def _as_list(value) -> list[str]:
    if isinstance(value, list):
        return [str(v) for v in value]
    if isinstance(value, dict):
        return [f"{k}: {', '.join(_as_list(v))}" for k, v in value.items()]
    return [str(value)]
