"""
In-app delivery: push the notification down the user's own websocket.

The row is already saved, so a client that was offline picks it up from
`/notifications/` on next load. The socket only makes it instant.
"""

from __future__ import annotations

from apps.core.realtime import broadcast, user_group


def send(notification) -> None:
    broadcast(
        user_group(notification.recipient_id),
        "notification.new",
        {
            "id": notification.id,
            "kind": notification.kind,
            "title": notification.title,
            "body": notification.body,
            "action_url": notification.action_url,
            "created_at": notification.created_at.isoformat(),
            "payload": notification.payload,
        },
    )
