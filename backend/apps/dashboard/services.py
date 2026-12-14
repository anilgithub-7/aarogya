"""
Aggregates for the dashboards.

Each function is one query shape over indexed columns, assembled in Python rather
than in a single monster query — easier to read, and each piece can be cached or
dropped independently when a screen does not need it.
"""

from __future__ import annotations

import datetime as dt
import statistics

from django.db.models import Count, DecimalField, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.accounts.models import DoctorProfile, Role, User
from apps.appointments.models import ACTIVE_APPOINTMENT_STATUSES, Appointment, AppointmentStatus
from apps.catalog.models import Department
from apps.queues.models import QueueEntry, QueueStatus


def headline(date: dt.date | None = None) -> dict:
    """The tiles across the top of the admin dashboard."""
    date = date or timezone.localdate()
    appointments_today = Appointment.objects.filter(scheduled_date=date)
    entries_today = QueueEntry.objects.filter(queue_date=date)

    by_status = {
        row["status"]: row["n"] for row in appointments_today.values("status").annotate(n=Count("id"))
    }
    completed = entries_today.filter(status=QueueStatus.COMPLETED)
    waits = [
        int((e.started_at - e.issued_at).total_seconds() // 60)
        for e in completed.only("started_at", "issued_at")
        if e.started_at
    ]

    total_closed = sum(
        by_status.get(s, 0) for s in (AppointmentStatus.COMPLETED, AppointmentStatus.NO_SHOW)
    )
    no_shows = by_status.get(AppointmentStatus.NO_SHOW, 0)

    return {
        "date": date.isoformat(),
        "appointments_today": appointments_today.count(),
        "completed_today": by_status.get(AppointmentStatus.COMPLETED, 0),
        "cancelled_today": by_status.get(AppointmentStatus.CANCELLED, 0),
        "no_shows_today": no_shows,
        "no_show_rate": round(no_shows / total_closed * 100, 1) if total_closed else 0.0,
        "currently_waiting": entries_today.filter(status=QueueStatus.WAITING).count(),
        "in_consultation": entries_today.filter(status=QueueStatus.IN_CONSULTATION).count(),
        "tokens_issued_today": entries_today.count(),
        "average_wait_minutes": round(statistics.mean(waits)) if waits else None,
        "median_wait_minutes": round(statistics.median(waits)) if waits else None,
        "doctors_on_duty": entries_today.values("doctor").distinct().count(),
        "active_doctors": DoctorProfile.objects.filter(
            user__is_active=True, is_accepting_appointments=True
        ).count(),
        "total_patients": User.objects.filter(role=Role.PATIENT, is_active=True).count(),
        "revenue_today": float(
            appointments_today.filter(status=AppointmentStatus.COMPLETED).aggregate(
                total=Coalesce(Sum("fee"), 0, output_field=DecimalField())
            )["total"]
        ),
    }


def appointment_trend(days: int = 14) -> list[dict]:
    """Booked / completed / no-show per day — the dashboard's main chart."""
    days = max(2, min(days, 90))
    today = timezone.localdate()
    start = today - dt.timedelta(days=days - 1)

    rows = (
        Appointment.objects.filter(scheduled_date__gte=start, scheduled_date__lte=today)
        .values("scheduled_date")
        .annotate(
            total=Count("id"),
            completed=Count("id", filter=Q(status=AppointmentStatus.COMPLETED)),
            cancelled=Count("id", filter=Q(status=AppointmentStatus.CANCELLED)),
            no_show=Count("id", filter=Q(status=AppointmentStatus.NO_SHOW)),
        )
    )
    indexed = {row["scheduled_date"]: row for row in rows}

    out = []
    for offset in range(days):
        date = start + dt.timedelta(days=offset)
        row = indexed.get(date, {})
        out.append({
            "date": date.isoformat(),
            "label": f"{date:%d %b}",
            "total": row.get("total", 0),
            "completed": row.get("completed", 0),
            "cancelled": row.get("cancelled", 0),
            "no_show": row.get("no_show", 0),
        })
    return out


def department_load(date: dt.date | None = None) -> list[dict]:
    """Per-department throughput and current pressure."""
    date = date or timezone.localdate()
    rows = (
        Department.objects.filter(is_active=True)
        .annotate(
            tokens=Count("queue_entries", filter=Q(queue_entries__queue_date=date), distinct=True),
            waiting=Count(
                "queue_entries",
                filter=Q(queue_entries__queue_date=date, queue_entries__status=QueueStatus.WAITING),
                distinct=True,
            ),
            completed=Count(
                "queue_entries",
                filter=Q(queue_entries__queue_date=date,
                         queue_entries__status=QueueStatus.COMPLETED),
                distinct=True,
            ),
            booked=Count("appointments", filter=Q(appointments__scheduled_date=date), distinct=True),
        )
        .order_by("display_order", "name")
    )
    return [
        {
            "id": d.id, "name": d.name, "code": d.code, "color": d.color, "icon": d.icon,
            "tokens": d.tokens, "waiting": d.waiting, "completed": d.completed,
            "booked": d.booked,
        }
        for d in rows
    ]


def hourly_load(days: int = 7) -> list[dict]:
    """
    Arrivals per hour of the clinic day, averaged over the window.

    Aggregated in Python from the appointment's own start time rather than with a
    database hour-extract, so it behaves identically on SQLite and Postgres.
    """
    today = timezone.localdate()
    start = today - dt.timedelta(days=days - 1)
    rows = Appointment.objects.filter(
        scheduled_date__gte=start, scheduled_date__lte=today
    ).values_list("scheduled_start", flat=True)

    buckets: dict[int, int] = {}
    for start_time in rows:
        buckets[start_time.hour] = buckets.get(start_time.hour, 0) + 1

    if not buckets:
        return []
    low, high = min(buckets), max(buckets)
    return [
        {
            "hour": hour,
            "label": f"{hour:02d}:00",
            "appointments": buckets.get(hour, 0),
            "average_per_day": round(buckets.get(hour, 0) / days, 1),
        }
        for hour in range(low, high + 1)
    ]


def doctor_utilisation(date: dt.date | None = None, limit: int = 12) -> list[dict]:
    """Who is carrying the load today, and how fast they are moving."""
    from apps.queues.services import pace_for

    date = date or timezone.localdate()
    doctors = (
        DoctorProfile.objects.filter(user__is_active=True)
        .select_related("user", "department")
        .annotate(
            booked=Count("appointments", filter=Q(appointments__scheduled_date=date), distinct=True),
            seen=Count(
                "queue_entries",
                filter=Q(queue_entries__queue_date=date,
                         queue_entries__status=QueueStatus.COMPLETED),
                distinct=True,
            ),
            waiting=Count(
                "queue_entries",
                filter=Q(queue_entries__queue_date=date,
                         queue_entries__status=QueueStatus.WAITING),
                distinct=True,
            ),
        )
        .order_by("-booked", "user__full_name")[:limit]
    )
    return [
        {
            "id": d.id,
            "name": d.display_name,
            "department": d.department.name,
            "specialization": d.specialization,
            "booked": d.booked,
            "seen": d.seen,
            "waiting": d.waiting,
            "pace_minutes": round(pace_for(d, d.id), 1),
            "utilisation": round(d.seen / d.booked * 100, 1) if d.booked else 0.0,
        }
        for d in doctors
    ]


def wait_time_trend(days: int = 14) -> list[dict]:
    """
    Daily median wait, measured from token issue to consultation start.

    This is the number that tells you whether the system is working. Everything
    else is activity; this is experience.
    """
    days = max(2, min(days, 90))
    today = timezone.localdate()
    start = today - dt.timedelta(days=days - 1)

    rows = QueueEntry.objects.filter(
        queue_date__gte=start, queue_date__lte=today,
        status=QueueStatus.COMPLETED, started_at__isnull=False,
    ).values_list("queue_date", "issued_at", "started_at")

    grouped: dict[dt.date, list[float]] = {}
    for date, issued_at, started_at in rows:
        if started_at > issued_at:
            grouped.setdefault(date, []).append((started_at - issued_at).total_seconds() / 60)

    out = []
    for offset in range(days):
        date = start + dt.timedelta(days=offset)
        samples = grouped.get(date, [])
        out.append({
            "date": date.isoformat(),
            "label": f"{date:%d %b}",
            "median_wait": round(statistics.median(samples)) if samples else None,
            "average_wait": round(statistics.mean(samples)) if samples else None,
            "patients": len(samples),
        })
    return out


def patient_dashboard(user) -> dict:
    """What a patient sees when they sign in."""
    from apps.queues.models import OPEN_QUEUE_STATUSES

    today = timezone.localdate()
    appointments = Appointment.objects.filter(patient=user)
    live_entry = (
        QueueEntry.objects.filter(
            appointment__patient=user, queue_date=today, status__in=OPEN_QUEUE_STATUSES
        )
        .with_related()
        .first()
    )
    return {
        "upcoming_count": appointments.active().filter(scheduled_date__gte=today).count(),
        "completed_count": appointments.filter(status=AppointmentStatus.COMPLETED).count(),
        "cancelled_count": appointments.filter(status=AppointmentStatus.CANCELLED).count(),
        "visits_this_year": appointments.filter(
            status=AppointmentStatus.COMPLETED, scheduled_date__year=today.year
        ).count(),
        "has_live_token": live_entry is not None,
    }


def doctor_dashboard(doctor, date: dt.date | None = None) -> dict:
    """What a doctor sees when they sign in."""
    from apps.queues.services import pace_for

    date = date or timezone.localdate()
    appointments = Appointment.objects.filter(doctor=doctor, scheduled_date=date)
    entries = QueueEntry.objects.filter(doctor=doctor, queue_date=date)
    seen = entries.filter(status=QueueStatus.COMPLETED)

    durations = [e.consultation_minutes for e in seen if e.consultation_minutes is not None]
    return {
        "date": date.isoformat(),
        "booked_today": appointments.count(),
        "checked_in": entries.count(),
        "waiting": entries.filter(status=QueueStatus.WAITING).count(),
        "seen_today": seen.count(),
        "no_shows": appointments.filter(status=AppointmentStatus.NO_SHOW).count(),
        "pace_minutes": round(pace_for(doctor, doctor.id), 1),
        "average_consultation_minutes": round(statistics.mean(durations)) if durations else None,
        "upcoming_week": Appointment.objects.filter(
            doctor=doctor,
            scheduled_date__gt=date,
            scheduled_date__lte=date + dt.timedelta(days=7),
            status__in=ACTIVE_APPOINTMENT_STATUSES,
        ).count(),
    }
