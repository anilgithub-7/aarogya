"""
SMS delivery.

An adapter boundary, not an integration: swap `SMS_BACKEND` for a provider class
with the same `send(notification)` signature and nothing else changes. The console
backend is the default so development and tests never touch a paid service.
"""

from __future__ import annotations

import logging

from django.conf import settings
from django.utils.module_loading import import_string

logger = logging.getLogger("aarogya.notifications")


class BaseSMSBackend:
    def send(self, notification) -> None:  # pragma: no cover - interface
        raise NotImplementedError


class ConsoleSMSBackend(BaseSMSBackend):
    """Prints the message. The default everywhere except production."""

    def send(self, notification) -> None:
        phone = notification.recipient.phone or "(no phone on file)"
        logger.info(
            "SMS to %s [%s]: %s",
            phone,
            settings.SMS_SENDER_ID,
            _compose(notification),
        )


class HTTPSMSBackend(BaseSMSBackend):
    """
    Skeleton for a real gateway. Left unimplemented on purpose: wiring a specific
    vendor's auth and payload shape is a deployment decision, and a half-guessed
    integration is worse than an explicit gap.
    """

    def send(self, notification) -> None:  # pragma: no cover
        raise NotImplementedError(
            "Configure a real SMS provider here, or point SMS_BACKEND at your own class."
        )


def _compose(notification) -> str:
    """One SMS segment is 160 characters; spending them on a URL is rarely worth it."""
    text = f"{notification.title}. {notification.body}".replace("\n", " ")
    return text[:157] + "…" if len(text) > 160 else text


def send(notification) -> None:
    backend_path = settings.SMS_BACKEND
    backend_class = import_string(backend_path)
    backend_class().send(notification)
