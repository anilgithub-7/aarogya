"""
JWT authentication for websockets.

Browsers cannot set headers on a WebSocket handshake, so the token arrives as a
query parameter. It is validated before the consumer is allowed to accept, and the
resolved user is put in the scope; an invalid token yields AnonymousUser rather
than an exception, letting public consumers (the display board) still connect.
"""

from __future__ import annotations

import logging
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.middleware import BaseMiddleware
from django.contrib.auth.models import AnonymousUser

logger = logging.getLogger("aarogya.ws")


@database_sync_to_async
def _user_from_token(raw_token: str):
    from rest_framework_simplejwt.exceptions import TokenError
    from rest_framework_simplejwt.tokens import AccessToken

    from apps.accounts.models import User

    try:
        token = AccessToken(raw_token)
        return User.objects.filter(pk=token["user_id"], is_active=True).first() or AnonymousUser()
    except (TokenError, KeyError):
        return AnonymousUser()


class JWTAuthMiddleware(BaseMiddleware):
    async def __call__(self, scope, receive, send):
        query = parse_qs((scope.get("query_string") or b"").decode())
        token = (query.get("token") or [None])[0]
        scope["user"] = await _user_from_token(token) if token else AnonymousUser()
        # Consumers read the requested date from here rather than re-parsing.
        scope["query_date"] = (query.get("date") or [None])[0]
        return await super().__call__(scope, receive, send)
