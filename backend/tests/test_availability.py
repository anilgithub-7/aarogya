"""The availability service decides what can be booked. These are its rules."""

from __future__ import annotations

import datetime as dt

import pytest
from django.utils import timezone

from apps.scheduling.services import SlotReason, find_slot, get_slots, next_available_slot

pytestmark = pytest.mark.django_db


def test_slots_follow_the_schedule_window(doctor, tomorrow):
    day = get_slots(doctor, tomorrow)
    assert day.is_working_day
    # 09:00–17:00 in 20-minute slots is 24 slots.
    assert day.total == 24
    assert day.slots[0].start == dt.time(9, 0)
    assert day.slots[-1].end == dt.time(17, 0)


def test_no_slots_on_a_day_without_a_schedule(doctor, tomorrow):
    doctor.schedules.filter(weekday=tomorrow.weekday()).delete()
    day = get_slots(doctor, tomorrow)
    assert not day.is_working_day
    assert "does not hold clinic" in day.note


def test_booked_slot_is_reported_as_booked(doctor, patient, tomorrow):
    from apps.appointments.services import book

    book(patient=patient, doctor=doctor, date=tomorrow, start=dt.time(10, 0))
    slot = find_slot(doctor, tomorrow, dt.time(10, 0))
    assert slot.is_available is False
    assert slot.reason == SlotReason.BOOKED


def test_time_off_blocks_only_the_hours_it_covers(doctor, tomorrow):
    from apps.scheduling.models import TimeOff

    TimeOff.objects.create(
        doctor=doctor, start_date=tomorrow, end_date=tomorrow,
        is_full_day=False, start_time=dt.time(10, 0), end_time=dt.time(12, 0),
        reason=TimeOff.Reason.SURGERY,
    )
    day = get_slots(doctor, tomorrow)
    blocked = [s for s in day.slots if not s.is_available]
    assert {s.start for s in blocked} == {
        dt.time(10, 0), dt.time(10, 20), dt.time(10, 40),
        dt.time(11, 0), dt.time(11, 20), dt.time(11, 40),
    }
    assert all(s.reason == SlotReason.TIME_OFF for s in blocked)
    assert find_slot(doctor, tomorrow, dt.time(9, 40)).is_available


def test_full_day_time_off_blocks_everything(doctor, tomorrow):
    from apps.scheduling.models import TimeOff

    TimeOff.objects.create(doctor=doctor, start_date=tomorrow, end_date=tomorrow, is_full_day=True)
    day = get_slots(doctor, tomorrow)
    assert day.available_count == 0


def test_past_dates_offer_nothing(doctor):
    yesterday = timezone.localdate() - dt.timedelta(days=1)
    day = get_slots(doctor, yesterday)
    assert day.total == 0
    assert "passed" in day.note


def test_todays_elapsed_slots_are_not_bookable(doctor):
    """Whatever the hour, no slot already behind the clock may be offered."""
    today = timezone.localdate()
    now = timezone.localtime().time()
    day = get_slots(doctor, today)
    for slot in day.slots:
        if slot.start <= now:
            assert not slot.is_available
            assert slot.reason in (SlotReason.PAST, SlotReason.BOOKED, SlotReason.TIME_OFF)


def test_doctor_not_accepting_offers_nothing(doctor, tomorrow):
    doctor.is_accepting_appointments = False
    doctor.save(update_fields=["is_accepting_appointments"])
    day = get_slots(doctor, tomorrow)
    assert day.available_count == 0
    assert all(s.reason == SlotReason.NOT_ACCEPTING for s in day.slots)


def test_max_patients_caps_the_window(doctor, patients, tomorrow):
    """A window capped at 2 patients stops offering slots once 2 are booked,
    even though the clock still has room."""
    from apps.appointments.services import book

    schedule = doctor.schedules.get(weekday=tomorrow.weekday())
    schedule.max_patients = 2
    schedule.save(update_fields=["max_patients"])

    book(patient=patients[0], doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    book(patient=patients[1], doctor=doctor, date=tomorrow, start=dt.time(9, 20))

    day = get_slots(doctor, tomorrow)
    assert day.available_count == 0
    assert find_slot(doctor, tomorrow, dt.time(14, 0)).reason == SlotReason.WINDOW_FULL


def test_next_available_skips_a_blocked_day(doctor, tomorrow):
    from apps.scheduling.models import TimeOff

    TimeOff.objects.create(doctor=doctor, start_date=tomorrow, end_date=tomorrow, is_full_day=True)
    date, slot = next_available_slot(doctor, from_date=tomorrow, horizon_days=5)
    assert date == tomorrow + dt.timedelta(days=1)
    assert slot.is_available


def test_calendar_range_marks_each_day(doctor, tomorrow):
    from apps.scheduling.services import get_availability_range

    rows = get_availability_range(doctor, tomorrow, 5)
    assert len(rows) == 5
    assert all(row["status"] in ("available", "full", "closed", "time_off") for row in rows)
    assert rows[0]["available_slots"] > 0


# --------------------------------------------------------------------- bulk replace
@pytest.mark.django_db
class TestBulkScheduleReplace:
    """
    Replacing a whole week in one request.

    The doctor is named once, at the top. An earlier version reused the full
    schedule serializer for each window, which required `doctor` on every row —
    so a correct request from the UI failed with "doctor: This field is
    required" six times over. These tests pin the shape the client sends.
    """

    def test_a_week_is_replaced_without_naming_the_doctor_per_window(self, auth, doctor):
        response = auth(doctor.user).post(
            "/api/v1/scheduling/schedules/bulk-replace/",
            {
                "doctor": doctor.id,
                "windows": [
                    {"weekday": 0, "start_time": "08:00", "end_time": "12:00"},
                    {"weekday": 0, "start_time": "14:00", "end_time": "17:00"},
                    {"weekday": 2, "start_time": "09:00", "end_time": "13:00",
                     "slot_duration_minutes": 10, "max_patients": 12},
                ],
            },
            format="json",
        )
        assert response.status_code == 200, response.data
        assert len(response.data) == 3
        assert {row["weekday"] for row in response.data} == {0, 2}
        wednesday = next(row for row in response.data if row["weekday"] == 2)
        assert wednesday["slot_duration_minutes"] == 10
        assert wednesday["max_patients"] == 12
        # The old week is gone, not merged with the new one.
        assert all(row["doctor"] == doctor.id for row in response.data)

    def test_the_replacement_is_what_availability_then_uses(self, auth, doctor):
        monday = timezone.localdate()
        while monday.weekday() != 0:
            monday += dt.timedelta(days=1)

        auth(doctor.user).post(
            "/api/v1/scheduling/schedules/bulk-replace/",
            {
                "doctor": doctor.id,
                "windows": [{"weekday": 0, "start_time": "10:00", "end_time": "11:00"}],
            },
            format="json",
        )
        day = get_slots(doctor, monday)
        assert day.is_working_day
        assert [slot.start.strftime("%H:%M") for slot in day.slots] == ["10:00", "10:20", "10:40"]

    def test_overlapping_windows_in_one_request_are_refused_as_a_set(self, auth, doctor):
        response = auth(doctor.user).post(
            "/api/v1/scheduling/schedules/bulk-replace/",
            {
                "doctor": doctor.id,
                "windows": [
                    {"weekday": 1, "start_time": "09:00", "end_time": "12:00"},
                    {"weekday": 1, "start_time": "11:00", "end_time": "14:00"},
                ],
            },
            format="json",
        )
        assert response.status_code == 400
        assert "overlap" in str(response.data).lower()

    def test_a_window_that_ends_before_it_starts_is_refused(self, auth, doctor):
        response = auth(doctor.user).post(
            "/api/v1/scheduling/schedules/bulk-replace/",
            {
                "doctor": doctor.id,
                "windows": [{"weekday": 3, "start_time": "15:00", "end_time": "09:00"}],
            },
            format="json",
        )
        assert response.status_code == 400
