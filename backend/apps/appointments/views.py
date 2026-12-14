"""Appointment API. Status moves only through the explicit action endpoints."""

from __future__ import annotations

from django.db.models import Count
from django.utils import timezone
from drf_spectacular.utils import OpenApiResponse, extend_schema, extend_schema_view
from rest_framework import status as http_status
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.core.permissions import IsFrontDesk, IsOwnerOrStaff

from . import services
from .filters import AppointmentFilter
from .models import Appointment, AppointmentSource, AppointmentStatus
from .serializers import (
    AppointmentListSerializer,
    AppointmentSerializer,
    AppointmentStatsSerializer,
    BookAppointmentSerializer,
    CancelSerializer,
    CheckInSerializer,
    RescheduleSerializer,
)


@extend_schema_view(
    list=extend_schema(tags=["appointments"], summary="List appointments (scoped to the caller's role)"),
    retrieve=extend_schema(tags=["appointments"], summary="Appointment detail"),
    create=extend_schema(tags=["appointments"], summary="Book an appointment",
                         request=BookAppointmentSerializer, responses={201: AppointmentSerializer}),
)
class AppointmentViewSet(viewsets.ModelViewSet):
    """
    Patients see their own appointments, doctors see theirs, front-desk staff see
    all of them. That scoping is applied in `get_queryset`, so no endpoint on this
    viewset can leak across patients even if a filter is mis-specified.
    """

    permission_classes = [IsAuthenticated, IsOwnerOrStaff]
    filterset_class = AppointmentFilter
    search_fields = ["code", "patient__full_name", "patient__email",
                     "patient__patient_profile__mrn", "doctor__user__full_name", "reason"]
    ordering_fields = ["scheduled_date", "scheduled_start", "created_at", "priority"]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return (
            Appointment.objects.with_related()
            .select_related("queue_entry")
            .visible_to(self.request.user)
        )

    def get_serializer_class(self):
        if self.action == "create":
            return BookAppointmentSerializer
        if self.action == "list":
            return AppointmentListSerializer
        return AppointmentSerializer

    def get_throttles(self):
        if self.action == "create":
            self.throttle_scope = "booking"
        return super().get_throttles()

    # -- create ---------------------------------------------------------------
    def create(self, request, *args, **kwargs):
        serializer = BookAppointmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        user = request.user
        target_patient = data.get("patient")
        if target_patient and target_patient != user and not (user.is_admin or user.is_front_desk):
            raise PermissionDenied("You can only book appointments for yourself.")
        patient = target_patient or user
        if patient.role != "PATIENT":
            raise PermissionDenied(
                "Appointments are booked for patients. Staff booking on someone's "
                "behalf must supply that patient's id."
            )

        source = data["source"]
        if source != AppointmentSource.ONLINE and not (user.is_admin or user.is_front_desk):
            source = AppointmentSource.ONLINE

        appointment = services.book(
            patient=patient,
            doctor=data["doctor"],
            date=data["date"],
            start=data["start"],
            reason=data.get("reason", ""),
            symptoms=data.get("symptoms", ""),
            source=source,
            priority=data.get("priority", 0),
            notes=data.get("notes", "") if user.is_clinical_staff else "",
            created_by=user,
        )
        return Response(
            AppointmentSerializer(appointment, context=self.get_serializer_context()).data,
            status=http_status.HTTP_201_CREATED,
        )

    def perform_destroy(self, instance):
        # Appointments are never deleted — cancelling preserves the record.
        services.cancel(instance, actor=self.request.user, reason="Deleted by user")

    # -- actions --------------------------------------------------------------
    @extend_schema(tags=["appointments"], summary="Confirm a pending appointment",
                   request=None, responses={200: AppointmentSerializer})
    @action(detail=True, methods=["post"], permission_classes=[IsFrontDesk])
    def confirm(self, request, pk=None):
        appointment = services.confirm(self.get_object(), actor=request.user)
        return Response(self._render(appointment))

    @extend_schema(tags=["appointments"], summary="Cancel an appointment",
                   request=CancelSerializer, responses={200: AppointmentSerializer})
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        appointment = self.get_object()
        self.check_object_permissions(request, appointment)
        serializer = CancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        appointment = services.cancel(
            appointment, actor=request.user, reason=serializer.validated_data.get("reason", "")
        )
        return Response(self._render(appointment))

    @extend_schema(tags=["appointments"], summary="Move an appointment to a new slot",
                   request=RescheduleSerializer, responses={200: AppointmentSerializer})
    @action(detail=True, methods=["post"])
    def reschedule(self, request, pk=None):
        appointment = self.get_object()
        self.check_object_permissions(request, appointment)
        serializer = RescheduleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data.get("doctor") and not (request.user.is_admin or request.user.is_front_desk):
            raise PermissionDenied("Only staff can move a patient to a different doctor.")
        replacement = services.reschedule(
            appointment,
            date=data["date"],
            start=data["start"],
            doctor=data.get("doctor"),
            actor=request.user,
            reason=data.get("reason", ""),
        )
        return Response(self._render(replacement))

    @extend_schema(
        tags=["appointments"],
        summary="Check the patient in and issue a queue token",
        description="The hinge of the whole system: an appointment becomes a live "
        "queue position. Returns the appointment and the token that was issued.",
        request=CheckInSerializer,
        responses={200: OpenApiResponse(description="{appointment, queue_entry}")},
    )
    @action(detail=True, methods=["post"], url_path="check-in", permission_classes=[IsFrontDesk])
    def check_in(self, request, pk=None):
        serializer = CheckInSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        appointment, entry = services.check_in(
            self.get_object(), actor=request.user, room=serializer.validated_data.get("room")
        )
        from apps.queues.serializers import QueueEntrySerializer

        return Response({
            "appointment": self._render(appointment),
            "queue_entry": QueueEntrySerializer(entry, context=self.get_serializer_context()).data,
        })

    @extend_schema(tags=["appointments"], summary="Mark as a no-show",
                   request=CancelSerializer, responses={200: AppointmentSerializer})
    @action(detail=True, methods=["post"], url_path="no-show", permission_classes=[IsFrontDesk])
    def no_show(self, request, pk=None):
        serializer = CancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        appointment = services.mark_no_show(
            self.get_object(), actor=request.user, reason=serializer.validated_data.get("reason", "")
        )
        return Response(self._render(appointment))

    @extend_schema(tags=["appointments"], summary="Counts for the caller's dashboard",
                   responses={200: AppointmentStatsSerializer})
    @action(detail=False, methods=["get"])
    def stats(self, request):
        qs = self.get_queryset()
        today = timezone.localdate()
        by_status = {
            row["status"]: row["n"]
            for row in qs.values("status").annotate(n=Count("id"))
        }
        return Response({
            "total": sum(by_status.values()),
            "by_status": {s.value: by_status.get(s.value, 0) for s in AppointmentStatus},
            "today": qs.filter(scheduled_date=today).count(),
            "upcoming": qs.active().filter(scheduled_date__gte=today).count(),
        })

    @extend_schema(tags=["appointments"], summary="The caller's next appointment",
                   responses={200: AppointmentSerializer})
    @action(detail=False, methods=["get"])
    def next(self, request):
        appointment = self.get_queryset().upcoming().first()
        if not appointment:
            return Response({"detail": "Nothing scheduled.", "appointment": None})
        return Response({"detail": None, "appointment": self._render(appointment)})

    def _render(self, appointment) -> dict:
        return AppointmentSerializer(appointment, context=self.get_serializer_context()).data
