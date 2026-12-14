"""Liveness and readiness probes."""

from django.db import connection
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthView(APIView):
    """Process is up. Cheap enough for a per-second liveness probe."""

    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(tags=["system"], responses={200: dict})
    def get(self, request):
        return Response({"status": "ok", "service": "aarogya-api"})


class ReadyView(APIView):
    """Dependencies reachable. Used by orchestrators before routing traffic."""

    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(tags=["system"], responses={200: dict, 503: dict})
    def get(self, request):
        checks = {}
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
            checks["database"] = "ok"
        except Exception as exc:  # pragma: no cover
            checks["database"] = f"error: {exc}"

        try:
            from django.core.cache import cache

            cache.set("readyz", 1, 5)
            checks["cache"] = "ok" if cache.get("readyz") == 1 else "error: value not stored"
        except Exception as exc:  # pragma: no cover
            checks["cache"] = f"error: {exc}"

        healthy = all(v == "ok" for v in checks.values())
        return Response({"status": "ready" if healthy else "degraded", "checks": checks},
                        status=200 if healthy else 503)
