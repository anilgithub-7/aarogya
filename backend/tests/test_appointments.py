"""Booking rules and the appointment lifecycle."""

from __future__ import annotations

import datetime as dt

import pytest
from django.db import IntegrityError, transaction

from apps.appointments.models import Appointment, AppointmentSource, AppointmentStatus
from apps.appointments.services import (
    book,
    cancel,
    check_in,
    complete,
    confirm,
    reschedule,
    start_consultation,
    sweep_no_shows,
)
from apps.core.exceptions import DuplicateBooking, InvalidTransition, SlotUnavailable

pytestmark = pytest.mark.django_db


def test_booking_produces_a_readable_reference(doctor, patient, tomorrow):
    appointment = book(patient=patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    assert appointment.code.startswith("APT-")
    # The alphabet excludes I, O, 0 and 1 so a code can be read out over a counter.
    assert not set(appointment.code[4:]) & set("IO01")
    assert appointment.scheduled_end == dt.time(9, 20)
    assert appointment.fee == doctor.consultation_fee


def test_online_booking_starts_pending_and_walk_in_is_confirmed(doctor, patients, tomorrow):
    online = book(patient=patients[0], doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    assert online.status == AppointmentStatus.PENDING

    walk_in = book(
        patient=patients[1], doctor=doctor, date=tomorrow, start=dt.time(9, 20),
        source=AppointmentSource.WALK_IN,
    )
    assert walk_in.status == AppointmentStatus.CONFIRMED
    assert walk_in.confirmed_at is not None


def test_two_patients_cannot_hold_the_same_doctor_slot(doctor, patients, tomorrow):
    book(patient=patients[0], doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    with pytest.raises(SlotUnavailable):
        book(patient=patients[1], doctor=doctor, date=tomorrow, start=dt.time(9, 0))


def test_one_patient_cannot_be_in_two_places_at_once(doctor, second_doctor, patient, tomorrow):
    book(patient=patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    with pytest.raises(DuplicateBooking):
        book(patient=patient, doctor=second_doctor, date=tomorrow, start=dt.time(9, 0))


def test_the_database_itself_refuses_a_double_booking(doctor, patients, tomorrow):
    """
    The service layer checks availability, but the constraint is what holds under
    concurrency. Bypass the service and the database still says no.
    """
    book(patient=patients[0], doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    with pytest.raises(IntegrityError), transaction.atomic():
        Appointment.objects.create(
            patient=patients[1], doctor=doctor, department=doctor.department,
            scheduled_date=tomorrow, scheduled_start=dt.time(9, 0),
            scheduled_end=dt.time(9, 20), status=AppointmentStatus.CONFIRMED,
        )


def test_a_cancelled_slot_becomes_bookable_again(doctor, patients, tomorrow):
    first = book(patient=patients[0], doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    cancel(first, reason="Changed plans")
    second = book(patient=patients[1], doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    assert second.status in (AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED)


def test_booking_a_past_slot_is_refused(doctor, patient):
    from django.utils import timezone

    yesterday = timezone.localdate() - dt.timedelta(days=1)
    with pytest.raises(SlotUnavailable):
        book(patient=patient, doctor=doctor, date=yesterday, start=dt.time(9, 0))


def test_booking_a_time_the_doctor_does_not_work_is_refused(doctor, patient, tomorrow):
    with pytest.raises(SlotUnavailable):
        book(patient=patient, doctor=doctor, date=tomorrow, start=dt.time(20, 0))


# ------------------------------------------------------------------ lifecycle
def test_the_happy_path_walks_the_whole_lifecycle(doctor, patient, receptionist):
    from django.utils import timezone

    today = timezone.localdate()
    slot = _free_slot_today(doctor)
    appointment = Appointment.objects.create(
        patient=patient, doctor=doctor, department=doctor.department,
        scheduled_date=today, scheduled_start=slot,
        scheduled_end=dt.time(slot.hour, 59), status=AppointmentStatus.CONFIRMED,
    )
    appointment, entry = check_in(appointment, actor=receptionist)
    assert appointment.status == AppointmentStatus.CHECKED_IN
    assert entry.token_code.startswith("CARD-")

    start_consultation(appointment, actor=doctor.user)
    appointment.refresh_from_db()
    assert appointment.status == AppointmentStatus.IN_PROGRESS

    complete(appointment, actor=doctor.user)
    appointment.refresh_from_db()
    assert appointment.status == AppointmentStatus.COMPLETED
    assert appointment.completed_at is not None


@pytest.mark.parametrize(
    "start_status,target",
    [
        (AppointmentStatus.PENDING, "complete"),
        (AppointmentStatus.COMPLETED, "cancel"),
        (AppointmentStatus.CANCELLED, "confirm"),
        (AppointmentStatus.NO_SHOW, "confirm"),
    ],
)
def test_illegal_transitions_are_refused(doctor, patient, tomorrow, start_status, target):
    appointment = Appointment.objects.create(
        patient=patient, doctor=doctor, department=doctor.department,
        scheduled_date=tomorrow, scheduled_start=dt.time(11, 0),
        scheduled_end=dt.time(11, 20), status=start_status,
    )
    action = {"complete": complete, "cancel": cancel, "confirm": confirm}[target]
    with pytest.raises(InvalidTransition):
        action(appointment)


def test_checking_in_on_the_wrong_day_is_refused(doctor, patient, tomorrow, receptionist):
    from apps.core.exceptions import DomainError

    appointment = book(
        patient=patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0), auto_confirm=True
    )
    with pytest.raises(DomainError, match="not today"):
        check_in(appointment, actor=receptionist)


def test_checking_in_confirms_a_pending_appointment(doctor, patient, receptionist):
    """Arriving in person is confirmation enough; the desk should not have to
    press confirm and then check-in."""
    from django.utils import timezone

    appointment = Appointment.objects.create(
        patient=patient, doctor=doctor, department=doctor.department,
        scheduled_date=timezone.localdate(), scheduled_start=_free_slot_today(doctor),
        scheduled_end=dt.time(23, 59), status=AppointmentStatus.PENDING,
    )
    appointment, _ = check_in(appointment, actor=receptionist)
    assert appointment.status == AppointmentStatus.CHECKED_IN
    assert appointment.confirmed_at is not None


def test_cancelling_removes_a_live_token(doctor, patient, receptionist):
    from django.utils import timezone

    from apps.queues.models import QueueStatus

    appointment = Appointment.objects.create(
        patient=patient, doctor=doctor, department=doctor.department,
        scheduled_date=timezone.localdate(), scheduled_start=_free_slot_today(doctor),
        scheduled_end=dt.time(23, 59), status=AppointmentStatus.CONFIRMED,
    )
    appointment, entry = check_in(appointment, actor=receptionist)
    cancel(appointment, actor=receptionist, reason="Patient left")
    entry.refresh_from_db()
    # Otherwise "call next" lands on someone who has gone home.
    assert entry.status == QueueStatus.LEFT


def test_reschedule_moves_the_patient_and_frees_the_old_slot(doctor, patient, tomorrow):
    original = book(
        patient=patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0), auto_confirm=True
    )
    later = tomorrow + dt.timedelta(days=1)
    replacement = reschedule(original, date=later, start=dt.time(10, 0), reason="Work clash")

    original.refresh_from_db()
    assert original.status == AppointmentStatus.CANCELLED
    assert replacement.scheduled_date == later
    assert replacement.rescheduled_from_id == original.id
    assert replacement.status == AppointmentStatus.CONFIRMED

    from apps.scheduling.services import find_slot

    assert find_slot(doctor, tomorrow, dt.time(9, 0)).is_available


def test_a_failed_reschedule_leaves_the_original_intact(doctor, patients, tomorrow):
    """
    The one outcome a reschedule must never produce is a patient with no
    appointment at all.
    """
    mine = book(
        patient=patients[0], doctor=doctor, date=tomorrow, start=dt.time(9, 0), auto_confirm=True
    )
    book(patient=patients[1], doctor=doctor, date=tomorrow, start=dt.time(10, 0))

    with pytest.raises(SlotUnavailable):
        reschedule(mine, date=tomorrow, start=dt.time(10, 0))

    mine.refresh_from_db()
    assert mine.status == AppointmentStatus.CONFIRMED
    assert mine.scheduled_start == dt.time(9, 0)


def test_sweep_closes_yesterdays_unattended_appointments(doctor, patient):
    from django.utils import timezone

    yesterday = timezone.localdate() - dt.timedelta(days=1)
    stale = Appointment.objects.create(
        patient=patient, doctor=doctor, department=doctor.department,
        scheduled_date=yesterday, scheduled_start=dt.time(9, 0),
        scheduled_end=dt.time(9, 20), status=AppointmentStatus.CONFIRMED,
    )
    assert sweep_no_shows() == 1
    stale.refresh_from_db()
    assert stale.status == AppointmentStatus.NO_SHOW


def test_sweep_leaves_future_appointments_alone(doctor, patient, tomorrow):
    future = book(
        patient=patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0), auto_confirm=True
    )
    sweep_no_shows()
    future.refresh_from_db()
    assert future.status == AppointmentStatus.CONFIRMED


def _free_slot_today(doctor) -> dt.time:
    """A slot today that is still bookable, whatever time the suite runs at."""
    from django.utils import timezone

    now = timezone.localtime()
    return (now + dt.timedelta(minutes=30)).time().replace(second=0, microsecond=0)
