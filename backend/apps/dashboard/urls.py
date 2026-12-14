from django.urls import path

from .views import (
    AdminDashboardView,
    AppointmentTrendView,
    AuditLogView,
    MyDashboardView,
    WaitTimeTrendView,
)

urlpatterns = [
    path("", MyDashboardView.as_view(), name="my-dashboard"),
    path("admin/", AdminDashboardView.as_view(), name="admin-dashboard"),
    path("trends/appointments/", AppointmentTrendView.as_view(), name="appointment-trend"),
    path("trends/wait-times/", WaitTimeTrendView.as_view(), name="wait-time-trend"),
    path("audit-log/", AuditLogView.as_view(), name="audit-log"),
]
