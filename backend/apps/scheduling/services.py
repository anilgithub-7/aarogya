"""
Availability: the single source of truth for "can this patient book that minute?".

The booking UI, the booking validator and the walk-in desk all call `get_slots`.
Because they share one implementation, the UI can never offer a slot the API will
reject — the classic failure of hospital booking systems, where a patient taps a
visible slot and gets an opaque error.
"""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass, field

from django.db.models import Count
from django.utils import timezone

from apps.core.utils import add_minutes, minutes_between

from .models import DoctorSchedule, TimeOff

# How far ahead a patient may book. Beyond this, schedules are too likely to change.
MAX_BOOKING_HORIZON_DAYS = 90


class SlotReason:
    PAST = "past"
    BOOKED = "booked"
    TIME_OFF = "time_off"
    WINDOW_FULL = "window_full"
    NOT_ACCEPTING = "not_accepting"
    TOO_FAR = "too_far_ahead"
    NO_SCHEDULE = "no_schedule"


@dataclass(slots=True)
class Slot:
    start: dt.time
    end: dt.time
    is_available: bool = True
    reason: str | None = None
    schedule_id: int | None = None
    room_id: int | None = None
    room_name: str | None = None

    def as_dict(self) -> dict:
        return {
            "start": self.start.strftime("%H:%M"),
            "end": self.end.strftime("%H:%M"),
            "is_available": self.is_available,
            "reason": self.reason,
            "schedule_id": self.schedule_id,
            "room_id": self.room_id,
            "room_name": self.room_name,
        }


@dataclass(slots=True)
class DayAvailability:
    date: dt.date
    doctor_id: int
    slots: list[Slot] = field(default_factory=list)
    note: str | None = None

    @property
    def total(self) -> int:
        return len(self.slots)

    @property
    def available_count(self) -> int:
        return sum(1 for s in self.slots if s.is_available)

    @property
    def is_working_day(self) -> bool:
        return bool(self.slots)

    def as_dict(self) -> dict:
        return {
            "date": self.date.isoformat(),
            "doctor": self.doctor_id,
            "weekday": self.date.weekday(),
            "is_working_day": self.is_working_day,
            "total_slots": self.total,
            "available_slots": self.available_count,
            "note": self.note,
            "slots": [s.as_dict() for s in self.slots],
        }


def _booked_starts(doctor, date: dt.date) -> dict[dt.time, int]:
    """Slot-start -> count of live appointments. A count, not a set, so the
    capacity check and the conflict check read the same data."""
    from apps.appointments.models import ACTIVE_APPOINTMENT_STATUSES, Appointment

    rows = (
        Appointment.objects.filter(
            doctor_id=doctor.id,
            scheduled_date=date,
            status__in=ACTIVE_APPOINTMENT_STATUSES,
        )
        .values("scheduled_start")
        .annotate(n=Count("id"))
    )
    return {row["scheduled_start"]: row["n"] for row in rows}


def _time_off_for(doctor, start_date: dt.date, end_date: dt.date) -> list[TimeOff]:
    return list(
        TimeOff.objects.filter(
            doctor_id=doctor.id, start_date__lte=end_date, end_date__gte=start_date
        )
    )


def _schedules_for(doctor, weekdays: set[int]) -> list[DoctorSchedule]:
    return list(
        DoctorSchedule.objects.select_related("room", "doctor")
        .filter(doctor_id=doctor.id, is_active=True, weekday__in=weekdays)
        .order_by("weekday", "start_time")
    )


def get_slots(doctor, date: dt.date, *, include_unavailable: bool = True) -> DayAvailability:
    """
    Every bookable minute on `date` for `doctor`, each marked available or not and
    carrying the reason why. Reasons are returned rather than silently filtered so
    the UI can show "fully booked" differently from "doctor on leave".
    """
    day = DayAvailability(date=date, doctor_id=doctor.id)
    today = timezone.localdate()

    if date < today:
        day.note = "This date has passed."
        return day
    if (date - today).days > MAX_BOOKING_HORIZON_DAYS:
        day.note = f"Booking opens {MAX_BOOKING_HORIZON_DAYS} days ahead at most."
        return day

    schedules = [s for s in _schedules_for(doctor, {date.weekday()}) if s.covers(date)]
    if not schedules:
        day.note = f"{doctor.display_name} does not hold clinic on {date:%A}s."
        return day

    accepting = doctor.is_accepting_appointments
    if not accepting:
        day.note = f"{doctor.display_name} is not accepting new appointments."

    time_off = _time_off_for(doctor, date, date)
    booked = _booked_starts(doctor, date)
    now_local = timezone.localtime()
    is_today = date == today

    for schedule in schedules:
        slot_minutes = schedule.effective_slot_minutes
        capacity = schedule.capacity
        window_taken = sum(
            count for start, count in booked.items() if schedule.start_time <= start < schedule.end_time
        )

        cursor = schedule.start_time
        emitted = 0
        while minutes_between(cursor, schedule.end_time) >= slot_minutes:
            end = add_minutes(cursor, slot_minutes)
            slot = Slot(
                start=cursor,
                end=end,
                schedule_id=schedule.id,
                room_id=schedule.room_id,
                room_name=schedule.room.name if schedule.room else None,
            )

            if not accepting:
                slot.is_available, slot.reason = False, SlotReason.NOT_ACCEPTING
            elif booked.get(cursor):
                slot.is_available, slot.reason = False, SlotReason.BOOKED
            elif any(block.blocks(date, cursor, end) for block in time_off):
                slot.is_available, slot.reason = False, SlotReason.TIME_OFF
            elif is_today and cursor <= now_local.time():
                slot.is_available, slot.reason = False, SlotReason.PAST
            elif capacity and window_taken >= capacity:
                # The window is at its patient cap even though this minute is free.
                slot.is_available, slot.reason = False, SlotReason.WINDOW_FULL

            if slot.is_available or include_unavailable:
                day.slots.append(slot)
            emitted += 1
            cursor = end

            # Defensive: a corrupt 0-minute slot duration would spin forever.
            if emitted > 500:  # pragma: no cover
                break

    day.slots.sort(key=lambda s: s.start)
    return day


def get_availability_range(doctor, start_date: dt.date, days: int = 14) -> list[dict]:
    """
    Compact per-day summary for the booking calendar: enough to grey out days
    before the patient taps one, without shipping every slot of a fortnight.
    """
    days = max(1, min(days, 60))
    today = timezone.localdate()
    start_date = max(start_date, today)
    end_date = start_date + dt.timedelta(days=days - 1)

    weekdays = {(start_date + dt.timedelta(days=i)).weekday() for i in range(days)}
    schedules = list(_schedules_for(doctor, weekdays))
    by_weekday: dict[int, list[DoctorSchedule]] = {}
    for schedule in schedules:
        by_weekday.setdefault(schedule.weekday, []).append(schedule)

    time_off = _time_off_for(doctor, start_date, end_date)
    booked_by_date = _booked_counts_by_date(doctor, start_date, end_date)
    now_time = timezone.localtime().time()

    out: list[dict] = []
    for offset in range(days):
        date = start_date + dt.timedelta(days=offset)
        windows = [s for s in by_weekday.get(date.weekday(), []) if s.covers(date)]
        if not windows:
            out.append({
                "date": date.isoformat(), "is_working_day": False,
                "total_slots": 0, "available_slots": 0, "status": "closed",
            })
            continue

        full_day_off = any(
            t.is_full_day and t.start_date <= date <= t.end_date for t in time_off
        )
        total = sum(
            s.capacity if s.capacity else s.duration_minutes // s.effective_slot_minutes
            for s in windows
        )
        taken = booked_by_date.get(date, 0)

        if full_day_off:
            status, available = "time_off", 0
        elif not doctor.is_accepting_appointments:
            status, available = "closed", 0
        else:
            available = max(total - taken, 0)
            if date == timezone.localdate():
                # Rough discount for windows already behind the clock.
                elapsed = sum(
                    1
                    for s in windows
                    for i in range(s.duration_minutes // s.effective_slot_minutes)
                    if add_minutes(s.start_time, i * s.effective_slot_minutes) <= now_time
                )
                available = max(available - elapsed, 0)
            status = "available" if available else "full"

        out.append({
            "date": date.isoformat(),
            "is_working_day": True,
            "total_slots": total,
            "available_slots": available,
            "status": status,
        })
    return out


def _booked_counts_by_date(doctor, start_date: dt.date, end_date: dt.date) -> dict[dt.date, int]:
    from apps.appointments.models import ACTIVE_APPOINTMENT_STATUSES, Appointment

    rows = (
        Appointment.objects.filter(
            doctor_id=doctor.id,
            scheduled_date__gte=start_date,
            scheduled_date__lte=end_date,
            status__in=ACTIVE_APPOINTMENT_STATUSES,
        )
        .values("scheduled_date")
        .annotate(n=Count("id"))
    )
    return {row["scheduled_date"]: row["n"] for row in rows}


def find_slot(doctor, date: dt.date, start: dt.time) -> Slot | None:
    """Locate one specific slot, available or not. Used by the booking validator."""
    for slot in get_slots(doctor, date).slots:
        if slot.start == start:
            return slot
    return None


def next_available_slot(doctor, *, from_date: dt.date | None = None, horizon_days: int = 14):
    """
    First bookable slot from `from_date` onward — powers the "earliest available"
    shortcut, which is what most patients actually want.
    """
    start = from_date or timezone.localdate()
    for offset in range(horizon_days):
        date = start + dt.timedelta(days=offset)
        day = get_slots(doctor, date, include_unavailable=False)
        if day.slots:
            return date, day.slots[0]
    return None, None


def describe_working_week(doctor) -> list[dict]:
    """Human-readable weekly hours for the doctor's public profile card."""
    schedules = _schedules_for(doctor, set(range(7)))
    grouped: dict[int, list[str]] = {}
    for schedule in schedules:
        grouped.setdefault(schedule.weekday, []).append(
            f"{schedule.start_time:%H:%M}–{schedule.end_time:%H:%M}"
        )
    labels = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    return [
        {"weekday": i, "label": labels[i], "windows": grouped.get(i, [])}
        for i in range(7)
    ]
