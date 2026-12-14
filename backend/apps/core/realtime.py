"""
One place that knows how to put an event on a websocket group.

Domain services call `broadcast(...)`; they never import channels directly. If the
channel layer is missing or down, the event is dropped with a warning — the REST
state is still correct and clients reconcile on their next poll, so a Redis blip
degrades the live feel instead of failing a check-in.
"""

from __future__ import annotations

import logging
from typing import Any

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

logger = logging.getLogger("aarogya.realtime")


def department_group(department_code: str, date_iso: str) -> str:
    return f"queue.dept.{department_code}.{date_iso}".replace(" ", "_")


def doctor_group(doctor_id: int, date_iso: str) -> str:
    return f"queue.doctor.{doctor_id}.{date_iso}"


def user_group(user_id: int) -> str:
    return f"user.{user_id}"


def broadcast(groups: list[str] | str, event: str, payload: dict[str, Any]) -> None:
    if isinstance(groups, str):
        groups = [groups]
    layer = get_channel_layer()
    if layer is None:  # pragma: no cover
        logger.warning("No channel layer configured; dropping %s", event)
        return
    message = {"type": "fanout", "event": event, "payload": payload}
    for group in groups:
        try:
            async_to_sync(layer.group_send)(group, message)
        except Exception:  # pragma: no cover - never break the request
            logger.exception("Broadcast of %s to %s failed", event, group)
