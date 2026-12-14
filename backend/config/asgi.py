"""
ASGI entrypoint. HTTP and WebSocket in one application.

The websocket branch is wrapped in origin validation so a page on another domain
cannot open a socket against this API with a token it scraped.
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

# Django must be set up before anything imports models — consumers do.
django_asgi_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402
from channels.security.websocket import AllowedHostsOriginValidator  # noqa: E402
from django.conf import settings  # noqa: E402

from apps.queues.middleware import JWTAuthMiddleware  # noqa: E402
from apps.queues.routing import websocket_urlpatterns  # noqa: E402

websocket_application = JWTAuthMiddleware(URLRouter(websocket_urlpatterns))

if not settings.DEBUG:
    websocket_application = AllowedHostsOriginValidator(websocket_application)

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": websocket_application,
    }
)
