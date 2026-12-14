"""
Root URL configuration.

Everything the frontend touches lives under /api/v1/. Versioning the prefix from
day one means a breaking change can ship as /api/v2/ beside the old one instead of
requiring every client to update at once.
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)

from apps.accounts.urls import auth_urlpatterns
from apps.core.views import HealthView, ReadyView

api_v1 = [
    path("auth/", include((auth_urlpatterns, "auth"))),
    path("catalog/", include("apps.catalog.urls")),
    path("accounts/", include("apps.accounts.urls")),
    path("scheduling/", include("apps.scheduling.urls")),
    path("appointments/", include("apps.appointments.urls")),
    path("queues/", include("apps.queues.urls")),
    path("notifications/", include("apps.notifications.urls")),
    path("dashboard/", include("apps.dashboard.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(api_v1)),
    # Contract for the frontend's generated client.
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
    path("healthz", HealthView.as_view(), name="healthz"),
    path("readyz", ReadyView.as_view(), name="readyz"),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

admin.site.site_header = "Aarogya administration"
admin.site.site_title = "Aarogya"
admin.site.index_title = "Hospital operations"
