"""Dashboard read endpoints. Shaped per role, not one payload for everybody."""

from __future__ import annotations

import datetime as dt

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import DoctorProfile
from apps.core.permissions import IsAdmin

from . import services
from .serializers import (
    AdminDashboardSerializer,
    AppointmentTrendPointSerializer,
    AuditEntrySerializer,
    MyDashboardSerializer,
    WaitTimePointSerializer,
)


def _date(raw: str | None) -> dt.date:
    from django.utils import timezone

    if not raw:
        return timezone.localdate()
    try:
        return dt.date.fromisoformat(raw)
    except ValueError:
        # `from None`: the underlying ValueError is an implementation detail of
        # fromisoformat, and the client only needs to be told the format.
        raise ValidationError({"date": "Use the format YYYY-MM-DD."}) from None


def _int(raw, default: int) -> int:
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


@extend_schema(
    tags=["dashboard"],
    summary="Administrator overview",
    description="Headline tiles, trends and per-department load in one response — "
    "the dashboard renders in a single round trip instead of six.",
    parameters=[OpenApiParameter("date", str), OpenApiParameter("days", int)],
    responses={200: AdminDashboardSerializer},
)
class AdminDashboardView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        date = _date(request.query_params.get("date"))
        days = max(2, min(_int(request.query_params.get("days"), 14), 90))
        return Response({
            "headline": services.headline(date),
            "appointment_trend": services.appointment_trend(days),
            "wait_time_trend": services.wait_time_trend(days),
            "department_load": services.department_load(date),
            "hourly_load": services.hourly_load(min(days, 30)),
            "doctor_utilisation": services.doctor_utilisation(date),
        })


@extend_schema(tags=["dashboard"], summary="Whatever suits the caller's role",
               description="One endpoint the frontend can call before it knows which "
                           "dashboard it is rendering.",
               responses={200: MyDashboardSerializer})
class MyDashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        date = _date(request.query_params.get("date"))

        if user.is_admin:
            return Response({
                "role": user.role,
                "headline": services.headline(date),
                "department_load": services.department_load(date),
                "appointment_trend": services.appointment_trend(14),
            })
        if user.is_doctor:
            doctor = DoctorProfile.objects.filter(user=user).select_related("department").first()
            if not doctor:
                return Response({"role": user.role, "detail": "No doctor profile attached."})
            return Response({
                "role": user.role,
                "doctor": {"id": doctor.id, "name": doctor.display_name,
                           "department": doctor.department.name},
                "summary": services.doctor_dashboard(doctor, date),
            })
        if user.is_front_desk:
            return Response({
                "role": user.role,
                "headline": services.headline(date),
                "department_load": services.department_load(date),
            })
        return Response({"role": user.role, "summary": services.patient_dashboard(user)})


@extend_schema(tags=["dashboard"], summary="Appointment trend series",
               parameters=[OpenApiParameter("days", int)],
               responses={200: AppointmentTrendPointSerializer(many=True)})
class AppointmentTrendView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(services.appointment_trend(_int(request.query_params.get("days"), 14)))


@extend_schema(tags=["dashboard"], summary="Wait-time trend series",
               parameters=[OpenApiParameter("days", int)],
               responses={200: WaitTimePointSerializer(many=True)})
class WaitTimeTrendView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(services.wait_time_trend(_int(request.query_params.get("days"), 14)))


@extend_schema(tags=["dashboard"], summary="Audit log (admin)",
               parameters=[OpenApiParameter("limit", int)],
               responses={200: AuditEntrySerializer(many=True)})
class AuditLogView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        from apps.core.models import AuditLog

        limit = max(1, min(_int(request.query_params.get("limit"), 50), 200))
        rows = AuditLog.objects.select_related("actor").all()[:limit]
        return Response([
            {
                "id": row.id,
                "created_at": row.created_at.isoformat(),
                "actor": row.actor_label,
                "verb": row.verb,
                "description": row.description,
                "target": row.target_label,
                "changes": row.changes,
                "ip_address": row.ip_address,
            }
            for row in rows
        ])
