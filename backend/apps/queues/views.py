"""Queue API: the doctor's console, the front desk, and the public board."""

from __future__ import annotations

import datetime as dt

from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import (
    OpenApiParameter,
    OpenApiResponse,
    extend_schema,
    extend_schema_view,
)
from rest_framework import status as http_status
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import DoctorProfile, Role, User
from apps.catalog.models import Department, Room
from apps.core.exceptions import DomainError
from apps.core.permissions import IsClinicalStaff, IsFrontDesk

from . import services
from .models import OPEN_QUEUE_STATUSES, QueueEntry, QueueStatus
from .serializers import (
    CallNextSerializer,
    MyQueueEntrySerializer,
    QueueEntrySerializer,
    QueueNoteSerializer,
    QueueOverviewSerializer,
    QueueSnapshotSerializer,
    RequeueSerializer,
    SetPrioritySerializer,
    WalkInSerializer,
)


def _parse_date(raw: str | None) -> dt.date:
    if not raw:
        return timezone.localdate()
    try:
        return dt.date.fromisoformat(raw)
    except ValueError:
        # `from None`: the underlying ValueError is an implementation detail of
        # fromisoformat, and the client only needs to be told the format.
        raise ValidationError({"date": "Use the format YYYY-MM-DD."}) from None


def _resolve_department(identifier: str | None) -> Department:
    if not identifier:
        raise ValidationError({"department": "A department id or code is required."})
    lookup = {"pk": identifier} if str(identifier).isdigit() else {"code": str(identifier).upper()}
    department = Department.objects.filter(**lookup).first()
    if not department:
        raise NotFound("No such department.")
    return department


@extend_schema_view(
    list=extend_schema(tags=["queues"], summary="List queue entries (scoped to the caller)"),
    retrieve=extend_schema(tags=["queues"], summary="Queue entry detail"),
)
class QueueEntryViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Read plus explicit action endpoints. There is no generic PATCH: a token's state
    may only change through `call`, `start`, `complete`, `skip`, `requeue` and
    `set-priority`, each of which is checked against the queue state machine.
    """

    serializer_class = QueueEntrySerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["department", "doctor", "status", "queue_date", "priority"]
    search_fields = ["token_code", "appointment__code", "appointment__patient__full_name"]
    ordering_fields = ["token_number", "issued_at", "priority"]

    def get_queryset(self):
        qs = QueueEntry.objects.with_related().visible_to(self.request.user)
        if self.action == "list" and not self.request.query_params.get("queue_date"):
            qs = qs.today()
        return qs.in_service_order()

    def get_throttles(self):
        if self.action in ("call_next", "call", "start", "complete", "skip", "recall",
                           "requeue", "set_priority", "walk_in"):
            self.throttle_scope = "queue_action"
        return super().get_throttles()

    def list(self, request, *args, **kwargs):
        # Positions are computed once over the whole page rather than per row.
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        rows = page if page is not None else list(queryset)
        services.annotate_positions([e for e in rows if e.is_open])
        serializer = self.get_serializer(rows, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    def _resolve_acting_doctor(self, request, supplied_id=None) -> DoctorProfile:
        """A doctor acts as themselves; staff must say whose queue they mean."""
        user = request.user
        if user.is_doctor:
            doctor = DoctorProfile.objects.filter(user=user).first()
            if not doctor:
                raise PermissionDenied("Your account has no doctor profile.")
            if supplied_id and int(supplied_id) != doctor.id:
                raise PermissionDenied("You can only work your own queue.")
            return doctor
        if not (user.is_admin or user.is_front_desk):
            raise PermissionDenied("Only clinical staff can advance a queue.")
        if not supplied_id:
            raise ValidationError({"doctor": "Specify which doctor's queue to advance."})
        doctor = DoctorProfile.objects.filter(pk=supplied_id).first()
        if not doctor:
            raise NotFound("No such doctor.")
        return doctor

    def _entry_or_403(self, request) -> QueueEntry:
        entry = self.get_object()
        user = request.user
        if user.is_doctor and entry.doctor.user_id != user.id:
            raise PermissionDenied("That token belongs to another doctor's queue.")
        if user.role == Role.PATIENT:
            raise PermissionDenied("Patients cannot change queue state.")
        return entry

    def _consulting_entry_or_403(self, request) -> QueueEntry:
        """
        For `start` and `complete`, which are narrower than the rest.

        Calling, recalling, skipping and reordering are queue management, and the
        front desk does them all day. Starting and completing a consultation is a
        clinical statement about what happened in the room, so only the doctor
        whose queue it is may make it — with administrators allowed through for
        corrections, since somebody has to be able to close a token left open by
        a doctor who went home.
        """
        entry = self._entry_or_403(request)
        user = request.user
        if user.is_admin:
            return entry
        if user.is_doctor and entry.doctor.user_id == user.id:
            return entry
        raise PermissionDenied(
            "Only the doctor seeing this patient can start or finish the "
            "consultation. You can call, recall, skip or reorder the queue."
        )

    # -- advancing ------------------------------------------------------------
    @extend_schema(
        tags=["queues"],
        summary="Call the next patient",
        description="Takes the head of the line under (priority, token number). "
        "Refuses if someone is already called or in consultation for this doctor — "
        "the remedy for a no-show at the door is `recall` or `skip`.",
        request=CallNextSerializer,
        responses={200: QueueEntrySerializer, 204: OpenApiResponse(description="Queue empty")},
    )
    @action(detail=False, methods=["post"], url_path="call-next", permission_classes=[IsClinicalStaff])
    def call_next(self, request):
        serializer = CallNextSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        doctor = self._resolve_acting_doctor(request, serializer.validated_data.get("doctor"))
        room_id = serializer.validated_data.get("room")
        room = Room.objects.filter(pk=room_id).first() if room_id else None

        entry = services.call_next(doctor, actor=request.user, room=room)
        if not entry:
            return Response(
                {"detail": "No one is waiting.", "code": "queue_empty"},
                status=http_status.HTTP_204_NO_CONTENT,
            )
        return Response(self._render(entry))

    @extend_schema(tags=["queues"], summary="Call one specific token", request=None,
                   responses={200: QueueEntrySerializer})
    @action(detail=True, methods=["post"], permission_classes=[IsClinicalStaff])
    def call(self, request, pk=None):
        entry = services.call_entry(self._entry_or_403(request), actor=request.user)
        return Response(self._render(entry))

    @extend_schema(tags=["queues"], summary="Announce a called token again", request=None,
                   responses={200: QueueEntrySerializer})
    @action(detail=True, methods=["post"], permission_classes=[IsClinicalStaff])
    def recall(self, request, pk=None):
        entry = services.recall(self._entry_or_403(request), actor=request.user)
        return Response(self._render(entry))

    @extend_schema(tags=["queues"], summary="Begin the consultation", request=None,
                   responses={200: QueueEntrySerializer})
    @action(detail=True, methods=["post"], permission_classes=[IsClinicalStaff])
    def start(self, request, pk=None):
        entry = services.start_consultation(
            self._consulting_entry_or_403(request), actor=request.user
        )
        return Response(self._render(entry))

    @extend_schema(tags=["queues"], summary="Finish the consultation",
                   request=QueueNoteSerializer, responses={200: QueueEntrySerializer})
    @action(detail=True, methods=["post"], permission_classes=[IsClinicalStaff])
    def complete(self, request, pk=None):
        serializer = QueueNoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = services.complete(
            self._consulting_entry_or_403(request), actor=request.user,
            note=serializer.validated_data.get("note", ""),
        )
        return Response(self._render(entry))

    @extend_schema(tags=["queues"], summary="Skip a patient who did not respond",
                   request=QueueNoteSerializer, responses={200: QueueEntrySerializer})
    @action(detail=True, methods=["post"], permission_classes=[IsClinicalStaff])
    def skip(self, request, pk=None):
        serializer = QueueNoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = services.skip(
            self._entry_or_403(request), actor=request.user,
            note=serializer.validated_data.get("note", ""),
        )
        return Response(self._render(entry))

    @extend_schema(tags=["queues"], summary="Put a skipped patient back in line",
                   request=RequeueSerializer, responses={200: QueueEntrySerializer})
    @action(detail=True, methods=["post"], permission_classes=[IsClinicalStaff])
    def requeue(self, request, pk=None):
        serializer = RequeueSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = services.requeue(
            self._entry_or_403(request), actor=request.user,
            to_front=serializer.validated_data["to_front"],
        )
        return Response(self._render(entry))

    @extend_schema(tags=["queues"], summary="Mark the patient as having left",
                   request=QueueNoteSerializer, responses={200: QueueEntrySerializer})
    @action(detail=True, methods=["post"], url_path="mark-left", permission_classes=[IsFrontDesk])
    def mark_left(self, request, pk=None):
        serializer = QueueNoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = services.mark_left(
            self._entry_or_403(request), actor=request.user,
            note=serializer.validated_data.get("note", ""),
        )
        return Response(self._render(entry))

    @extend_schema(
        tags=["queues"],
        summary="Change a token's priority",
        description="Escalation moves the patient up the service order without "
        "altering their printed token, so the slip in their hand stays valid.",
        request=SetPrioritySerializer,
        responses={200: QueueEntrySerializer},
    )
    @action(detail=True, methods=["post"], url_path="set-priority", permission_classes=[IsFrontDesk])
    def set_priority(self, request, pk=None):
        serializer = SetPrioritySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = services.set_priority(
            self._entry_or_403(request), serializer.validated_data["priority"], actor=request.user
        )
        return Response(self._render(entry))

    # -- reads ----------------------------------------------------------------
    @extend_schema(
        tags=["queues"],
        summary="A doctor's working list for the day",
        parameters=[OpenApiParameter("doctor", int), OpenApiParameter("date", str)],
    )
    @action(detail=False, methods=["get"], url_path="console", permission_classes=[IsClinicalStaff])
    def console(self, request):
        doctor = self._resolve_acting_doctor(request, request.query_params.get("doctor"))
        date = _parse_date(request.query_params.get("date"))
        entries = list(
            QueueEntry.objects.filter(doctor=doctor, queue_date=date)
            .with_related().in_service_order()
        )
        services.annotate_positions([e for e in entries if e.is_open])

        current = next((e for e in entries if e.status == QueueStatus.IN_CONSULTATION), None)
        calling = next((e for e in entries if e.status == QueueStatus.CALLED), None)
        waiting = [e for e in entries if e.status == QueueStatus.WAITING]
        done = [e for e in entries if e.status == QueueStatus.COMPLETED]

        return Response({
            "doctor": {
                "id": doctor.id, "name": doctor.display_name,
                "department": doctor.department.name,
                "room": doctor.room.name if doctor.room else None,
                "pace_minutes": round(services.pace_for(doctor), 1),
            },
            "date": date.isoformat(),
            "current": self._render(current) if current else None,
            "calling": self._render(calling) if calling else None,
            "waiting": [self._render(e) for e in waiting],
            "completed_count": len(done),
            "skipped": [self._render(e) for e in entries if e.status == QueueStatus.SKIPPED],
            "counts": {
                "waiting": len(waiting),
                "completed": len(done),
                "total": len(entries),
            },
        })

    @extend_schema(tags=["queues"], summary="My own live token",
                   responses={200: MyQueueEntrySerializer})
    @action(detail=False, methods=["get"], url_path="my-token")
    def my_token(self, request):
        """What the patient's phone polls — and what the socket pushes to it."""
        entry = (
            QueueEntry.objects.filter(
                appointment__patient=request.user,
                queue_date=timezone.localdate(),
                status__in=OPEN_QUEUE_STATUSES,
            )
            .with_related()
            .in_service_order()
            .first()
        )
        if not entry:
            return Response({"detail": "You have no live token today.", "entry": None})
        peers = list(
            QueueEntry.objects.filter(
                doctor_id=entry.doctor_id, queue_date=entry.queue_date
            ).open().with_related().in_service_order()
        )
        services.annotate_positions(peers)
        entry = next((e for e in peers if e.id == entry.id), entry)
        return Response({
            "detail": None,
            "entry": MyQueueEntrySerializer(entry, context=self.get_serializer_context()).data,
        })

    # -- walk-in --------------------------------------------------------------
    @extend_schema(
        tags=["queues"],
        summary="Register a walk-in and issue a token",
        description="One call for the front desk: find or create the patient, book "
        "the next free slot with that doctor, confirm it and check them in.",
        request=WalkInSerializer,
        responses={201: OpenApiResponse(description="{appointment, queue_entry, patient}")},
    )
    @action(detail=False, methods=["post"], url_path="walk-in", permission_classes=[IsFrontDesk])
    def walk_in(self, request):
        serializer = WalkInSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        doctor = DoctorProfile.objects.filter(pk=data["doctor"]).first()
        if not doctor:
            raise NotFound("No such doctor.")
        if not doctor.accepts_walk_ins:
            raise DomainError(f"{doctor.display_name} does not take walk-ins.")

        with transaction.atomic():
            patient = self._find_or_create_patient(data, request.user)

            from apps.appointments.models import AppointmentSource
            from apps.appointments.services import book, check_in
            from apps.scheduling.services import next_available_slot

            date, slot = next_available_slot(doctor, horizon_days=1)
            if not slot or date != timezone.localdate():
                raise DomainError(
                    f"{doctor.display_name} has no free slot left today. "
                    "Book a later date instead."
                )

            appointment = book(
                patient=patient,
                doctor=doctor,
                date=date,
                start=slot.start,
                reason=data.get("reason", ""),
                source=AppointmentSource.WALK_IN,
                priority=data.get("priority", 0),
                created_by=request.user,
                auto_confirm=True,
            )
            appointment, entry = check_in(appointment, actor=request.user)

        from apps.accounts.serializers import PatientSerializer
        from apps.appointments.serializers import AppointmentSerializer

        return Response(
            {
                "patient": PatientSerializer(
                    patient.patient_profile, context=self.get_serializer_context()
                ).data,
                "appointment": AppointmentSerializer(
                    appointment, context=self.get_serializer_context()
                ).data,
                "queue_entry": self._render(entry),
            },
            status=http_status.HTTP_201_CREATED,
        )

    @staticmethod
    def _find_or_create_patient(data: dict, actor) -> User:
        from apps.accounts.models import PatientProfile

        if data.get("patient"):
            patient = User.objects.filter(pk=data["patient"], role=Role.PATIENT).first()
            if not patient:
                raise NotFound("No such patient.")
        else:
            email = data["email"].lower().strip()
            patient = User.objects.filter(email=email).first()
            if patient and patient.role != Role.PATIENT:
                raise DomainError("That email belongs to a staff account.")
            if not patient:
                patient = User.objects.create_user(
                    email=email, password=None,
                    full_name=data["full_name"], phone=data.get("phone", ""),
                    role=Role.PATIENT,
                )
        PatientProfile.objects.get_or_create(user=patient)
        return patient

    def _render(self, entry) -> dict:
        return QueueEntrySerializer(entry, context=self.get_serializer_context()).data


@extend_schema(
    tags=["queues"],
    summary="Live queue snapshot for a department",
    description="Counts, who is being seen, who is next. Open to anonymous callers "
    "so a screen in the waiting room needs no credentials; names are shortened to a "
    "first name and an initial.",
    parameters=[
        OpenApiParameter("department", str, required=True, description="Department id or code"),
        OpenApiParameter("date", str, description="YYYY-MM-DD, defaults to today"),
    ],
    responses={200: QueueSnapshotSerializer},
)
class QueueBoardView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        department = _resolve_department(request.query_params.get("department"))
        date = _parse_date(request.query_params.get("date"))
        return Response(services.queue_snapshot(department, date))


@extend_schema(
    tags=["queues"],
    summary="Snapshots for every active department",
    description="Powers the hospital-wide overview board and the admin dashboard.",
    parameters=[OpenApiParameter("date", str)],
    responses={200: QueueOverviewSerializer},
)
class QueueOverviewView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        date = _parse_date(request.query_params.get("date"))
        departments = Department.objects.filter(is_active=True).order_by("display_order", "name")
        return Response({
            "date": date.isoformat(),
            "departments": [services.queue_snapshot(d, date) for d in departments],
        })
