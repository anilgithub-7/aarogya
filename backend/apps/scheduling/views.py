"""Schedule management and the availability endpoints the booking flow reads."""

from __future__ import annotations

import datetime as dt

from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import DoctorProfile
from apps.core.audit import record
from apps.core.models import AuditLog

from .models import DoctorSchedule, TimeOff
from .serializers import (
    AvailabilityDaySummarySerializer,
    BulkScheduleSerializer,
    DayAvailabilitySerializer,
    DoctorScheduleSerializer,
    NextAvailableSerializer,
    TimeOffSerializer,
    WorkingWeekSerializer,
)
from .services import (
    describe_working_week,
    get_availability_range,
    get_slots,
    next_available_slot,
)


def _can_manage(user, doctor: DoctorProfile) -> bool:
    """A doctor manages only their own hours; admins manage anyone's."""
    if user.is_admin:
        return True
    return user.is_doctor and doctor.user_id == user.id


def _resolve_doctor(doctor_id) -> DoctorProfile:
    doctor = (
        DoctorProfile.objects.select_related("user", "department")
        .filter(pk=doctor_id)
        .first()
    )
    if not doctor:
        raise NotFound("No such doctor.")
    return doctor


def _parse_date(raw: str | None, *, default: dt.date | None = None) -> dt.date:
    if not raw:
        if default is not None:
            return default
        raise ValidationError({"date": "A date is required (YYYY-MM-DD)."})
    try:
        return dt.date.fromisoformat(raw)
    except ValueError:
        # `from None`: the underlying ValueError is an implementation detail of
        # fromisoformat, and the client only needs to be told the format.
        raise ValidationError({"date": "Use the format YYYY-MM-DD."}) from None


@extend_schema_view(
    list=extend_schema(tags=["scheduling"], summary="List clinic windows"),
    create=extend_schema(tags=["scheduling"], summary="Add a clinic window"),
)
class DoctorScheduleViewSet(viewsets.ModelViewSet):
    serializer_class = DoctorScheduleSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["doctor", "weekday", "is_active", "doctor__department"]
    ordering_fields = ["weekday", "start_time"]

    queryset = DoctorSchedule.objects.none()  # replaced per request; declared for schema

    def get_queryset(self):
        # Clinic hours are readable by all staff — covering for a colleague needs
        # their timetable. The write guard below is what keeps edits to one's own.
        return DoctorSchedule.objects.select_related(
            "doctor__user", "doctor__department", "room"
        )

    def _guard(self, doctor: DoctorProfile):
        if not _can_manage(self.request.user, doctor):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You can only change your own clinic hours.")

    def perform_create(self, serializer):
        self._guard(serializer.validated_data["doctor"])
        schedule = serializer.save()
        record(verb=AuditLog.Verb.CREATE, target=schedule, actor=self.request.user,
               description=f"Added clinic window {schedule}", request=self.request)

    def perform_update(self, serializer):
        self._guard(serializer.instance.doctor)
        schedule = serializer.save()
        record(verb=AuditLog.Verb.UPDATE, target=schedule, actor=self.request.user,
               description=f"Updated clinic window {schedule}", request=self.request)

    def perform_destroy(self, instance):
        self._guard(instance.doctor)
        record(verb=AuditLog.Verb.DELETE, target=instance, actor=self.request.user,
               description=f"Removed clinic window {instance}", request=self.request)
        instance.delete()

    @extend_schema(
        tags=["scheduling"],
        summary="Replace a doctor's whole week",
        request=BulkScheduleSerializer,
        responses={200: DoctorScheduleSerializer(many=True)},
    )
    @action(detail=False, methods=["post"], url_path="bulk-replace")
    def bulk_replace(self, request):
        serializer = BulkScheduleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        doctor = serializer.validated_data["doctor"]
        self._guard(doctor)

        windows = serializer.validated_data["windows"]
        with transaction.atomic():
            DoctorSchedule.objects.filter(doctor=doctor).delete()  # soft delete
            created = [
                DoctorSchedule.objects.create(
                    doctor=doctor,
                    weekday=w["weekday"],
                    start_time=w["start_time"],
                    end_time=w["end_time"],
                    slot_duration_minutes=w.get("slot_duration_minutes"),
                    max_patients=w.get("max_patients", 0),
                    room=w.get("room"),
                    valid_from=w.get("valid_from"),
                    valid_to=w.get("valid_to"),
                    is_active=w.get("is_active", True),
                )
                for w in windows
            ]
        record(verb=AuditLog.Verb.UPDATE, target=doctor, actor=request.user,
               description=f"Replaced weekly schedule ({len(created)} windows)", request=request)
        return Response(DoctorScheduleSerializer(created, many=True).data)


@extend_schema_view(
    list=extend_schema(tags=["scheduling"], summary="List time off"),
    create=extend_schema(tags=["scheduling"], summary="Book time off"),
)
class TimeOffViewSet(viewsets.ModelViewSet):
    serializer_class = TimeOffSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["doctor", "reason", "is_full_day"]
    ordering_fields = ["start_date", "created_at"]

    def get_queryset(self):
        return TimeOff.objects.select_related("doctor__user", "created_by")

    def perform_create(self, serializer):
        doctor = serializer.validated_data["doctor"]
        if not _can_manage(self.request.user, doctor):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You can only book your own time off.")
        time_off = serializer.save(created_by=self.request.user)
        record(verb=AuditLog.Verb.CREATE, target=time_off, actor=self.request.user,
               description=str(time_off), request=self.request)

    def perform_destroy(self, instance):
        if not _can_manage(self.request.user, instance.doctor):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You can only remove your own time off.")
        record(verb=AuditLog.Verb.DELETE, target=instance, actor=self.request.user,
               description=f"Cancelled {instance}", request=self.request)
        instance.delete()


@extend_schema(
    tags=["scheduling"],
    summary="Slots for one doctor on one day",
    description="Every slot in the doctor's windows for that date, each flagged "
    "available or not with the reason (`booked`, `time_off`, `past`, `window_full`). "
    "Open to anonymous callers so the public booking page works before sign-in.",
    parameters=[
        OpenApiParameter("doctor", int, required=True, description="DoctorProfile id"),
        OpenApiParameter("date", str, required=True, description="YYYY-MM-DD"),
        OpenApiParameter("only_available", bool, description="Omit unavailable slots"),
    ],
    responses={200: DayAvailabilitySerializer},
)
class AvailabilityView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        doctor = _resolve_doctor(request.query_params.get("doctor"))
        date = _parse_date(request.query_params.get("date"), default=timezone.localdate())
        only_available = request.query_params.get("only_available") in ("1", "true", "True")
        day = get_slots(doctor, date, include_unavailable=not only_available)
        return Response(day.as_dict())


@extend_schema(
    tags=["scheduling"],
    summary="Day-by-day availability summary",
    description="Compact per-day counts for the booking calendar, so days can be "
    "greyed out before the patient picks one.",
    parameters=[
        OpenApiParameter("doctor", int, required=True),
        OpenApiParameter("start", str, description="YYYY-MM-DD, defaults to today"),
        OpenApiParameter("days", int, description="1–60, defaults to 14"),
    ],
    responses={200: AvailabilityDaySummarySerializer(many=True)},
)
class AvailabilityCalendarView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        doctor = _resolve_doctor(request.query_params.get("doctor"))
        start = _parse_date(request.query_params.get("start"), default=timezone.localdate())
        try:
            days = int(request.query_params.get("days", 14))
        except (TypeError, ValueError):
            days = 14
        return Response(get_availability_range(doctor, start, days))


@extend_schema(
    tags=["scheduling"],
    summary="Earliest available slot",
    parameters=[OpenApiParameter("doctor", int, required=True),
                OpenApiParameter("horizon_days", int)],
    responses={200: NextAvailableSerializer},
)
class NextAvailableView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        doctor = _resolve_doctor(request.query_params.get("doctor"))
        try:
            horizon = int(request.query_params.get("horizon_days", 14))
        except (TypeError, ValueError):
            horizon = 14
        date, slot = next_available_slot(doctor, horizon_days=max(1, min(horizon, 60)))
        if not slot:
            return Response(
                {"detail": f"No free slot in the next {horizon} days.", "date": None, "slot": None},
                status=status.HTTP_200_OK,
            )
        return Response({"detail": None, "date": date.isoformat(), "slot": slot.as_dict()})


@extend_schema(
    tags=["scheduling"],
    summary="A doctor's weekly hours, human readable",
    parameters=[OpenApiParameter("doctor", int, required=True)],
    responses={200: WorkingWeekSerializer},
)
class WorkingWeekView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        doctor = _resolve_doctor(request.query_params.get("doctor"))
        return Response({
            "doctor": doctor.id,
            "doctor_name": doctor.display_name,
            "week": describe_working_week(doctor),
        })
