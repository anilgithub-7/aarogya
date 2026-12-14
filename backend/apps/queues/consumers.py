"""
WebSocket consumers for the live queue.

Three audiences, three groups, one message envelope `{event, payload}`:

* the waiting-room display board and reception watch a *department*
* a doctor's console watches *their own* list
* a patient watches *themselves* — position, turn, notifications

Every event here is also derivable from a REST endpoint. If the socket drops, the
clients keep working on a 30-second refetch; the socket makes it feel live, it is
not the only path to the truth.
"""

from __future__ import annotations

import logging

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.utils import timezone

from apps.core.realtime import department_group, doctor_group, user_group

logger = logging.getLogger("aarogya.ws")


class BaseConsumer(AsyncJsonWebsocketConsumer):
    groups_joined: list[str]

    async def connect(self):
        self.groups_joined = []
        self.user = self.scope.get("user")
        ok = await self.authorize()
        if not ok:
            # 4403: application-level "forbidden". Clients treat 4xxx as final and
            # stop reconnecting, which a plain close would not signal.
            await self.close(code=4403)
            return
        await self.accept()
        for group in await self.group_names():
            await self.channel_layer.group_add(group, self.channel_name)
            self.groups_joined.append(group)
        logger.debug("Socket joined %s", self.groups_joined)
        await self.send_json({"event": "connected", "payload": await self.hello()})

    async def disconnect(self, code):
        for group in getattr(self, "groups_joined", []):
            await self.channel_layer.group_discard(group, self.channel_name)

    async def receive_json(self, content, **kwargs):
        # The only client-to-server message: a keepalive. Everything else is a
        # REST call, so there is no command surface to secure here.
        if content.get("type") == "ping":
            await self.send_json({"event": "pong", "payload": {}})

    async def fanout(self, message):
        await self.send_json({"event": message["event"], "payload": message["payload"]})

    # -- hooks -----------------------------------------------------------------
    async def authorize(self) -> bool:
        return True

    async def group_names(self) -> list[str]:
        return []

    async def hello(self) -> dict:
        return {}

    def requested_date(self) -> str:
        """
        The date whose groups this socket joins, always a concrete ISO string.

        Defaulting to `None` here would silently put the client in
        `queue.dept.CARD.None` while every broadcast goes to
        `queue.dept.CARD.2026-12-12` — the socket connects, stays open, and never
        receives anything.
        """
        return self.scope.get("query_date") or timezone.localdate().isoformat()


class DepartmentQueueConsumer(BaseConsumer):
    """
    `/ws/queue/<department_code>/[?date=YYYY-MM-DD]`

    Readable without a token: this feeds the public display board on a screen in
    the waiting room, and the payloads carry a token plus a shortened name only.
    """

    async def authorize(self) -> bool:
        self.department_code = self.scope["url_route"]["kwargs"]["department_code"].upper()
        self.date = self.requested_date()
        department = await self._load_department()
        if not department:
            return False
        self.department = department
        return True

    @database_sync_to_async
    def _load_department(self):
        from apps.catalog.models import Department

        return Department.objects.filter(code=self.department_code, is_active=True).first()

    async def group_names(self) -> list[str]:
        return [department_group(self.department_code, self.date)]

    async def hello(self) -> dict:
        return await self._snapshot()

    @database_sync_to_async
    def _snapshot(self) -> dict:
        import datetime as dt

        from .services import queue_snapshot

        return queue_snapshot(self.department, dt.date.fromisoformat(self.date))


class DoctorQueueConsumer(BaseConsumer):
    """`/ws/queue/doctor/<doctor_id>/` — the doctor's own console."""

    async def authorize(self) -> bool:
        user = self.user
        if not (user and user.is_authenticated):
            return False
        self.doctor_id = int(self.scope["url_route"]["kwargs"]["doctor_id"])
        self.date = self.requested_date()
        return await self._may_watch()

    @database_sync_to_async
    def _may_watch(self) -> bool:
        from apps.accounts.models import DoctorProfile

        if self.user.is_superuser or self.user.role in ("ADMIN", "RECEPTIONIST", "NURSE"):
            return DoctorProfile.objects.filter(pk=self.doctor_id).exists()
        # A doctor may only watch their own list.
        return DoctorProfile.objects.filter(pk=self.doctor_id, user_id=self.user.id).exists()

    async def group_names(self) -> list[str]:
        return [doctor_group(self.doctor_id, self.date)]

    async def hello(self) -> dict:
        return {"doctor_id": self.doctor_id, "date": self.date}


class UserConsumer(BaseConsumer):
    """
    `/ws/me/` — the signed-in user's own channel.

    Carries queue position updates and in-app notifications. Scoped to one user id
    taken from the authenticated token, never from the URL, so it cannot be pointed
    at someone else's feed.
    """

    async def authorize(self) -> bool:
        return bool(self.user and self.user.is_authenticated)

    async def group_names(self) -> list[str]:
        return [user_group(self.user.id)]

    async def hello(self) -> dict:
        return {"user_id": self.user.id, "role": self.user.role}
