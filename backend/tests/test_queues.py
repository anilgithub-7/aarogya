"""Queue mechanics: token issuing, service order, and wait estimation."""

from __future__ import annotations

import datetime as dt
from concurrent.futures import ThreadPoolExecutor

import pytest
from django.db import connection
from django.utils import timezone

from apps.appointments.models import Appointment, AppointmentStatus
from apps.appointments.services import check_in
from apps.core.exceptions import DomainError, InvalidTransition, QueueConflict
from apps.queues.models import QueueEntry, QueueSequence, QueueStatus
from apps.queues.services import (
    call_next,
    complete,
    estimate_wait_minutes,
    median_consultation_minutes,
    pace_for,
    queue_snapshot,
    recall,
    requeue,
    set_priority,
    skip,
    start_consultation,
)

pytestmark = pytest.mark.django_db


def _appointment(doctor, patient, *, minutes_from_now: int = 30, status=AppointmentStatus.CONFIRMED,
                 priority: int = 0) -> Appointment:
    start = (timezone.localtime() + dt.timedelta(minutes=minutes_from_now)).time()
    return Appointment.objects.create(
        patient=patient, doctor=doctor, department=doctor.department, room=doctor.room,
        scheduled_date=timezone.localdate(),
        scheduled_start=start.replace(second=0, microsecond=0),
        scheduled_end=dt.time(23, 59), status=status, priority=priority,
    )


# ------------------------------------------------------------------ issuing
def test_tokens_are_issued_in_sequence_with_the_department_prefix(doctor, patients, receptionist):
    codes = []
    for index, patient in enumerate(patients[:4]):
        appointment = _appointment(doctor, patient, minutes_from_now=30 + index)
        _, entry = check_in(appointment, actor=receptionist)
        codes.append(entry.token_code)
    assert codes == ["CARD-001", "CARD-002", "CARD-003", "CARD-004"]


def test_the_sequence_row_tracks_the_last_number(doctor, patient, receptionist):
    check_in(_appointment(doctor, patient), actor=receptionist)
    sequence = QueueSequence.objects.get(department=doctor.department, queue_date=timezone.localdate())
    assert sequence.last_number == 1


def test_checking_in_twice_returns_the_same_token(doctor, patient, receptionist):
    """Reception double-clicking must not consume two numbers."""
    appointment = _appointment(doctor, patient)
    _, first = check_in(appointment, actor=receptionist)

    from apps.queues.services import issue_token

    second = issue_token(appointment, actor=receptionist)
    assert second.id == first.id
    assert QueueEntry.objects.count() == 1


requires_row_locking = pytest.mark.skipif(
    connection.vendor == "sqlite",
    reason=(
        "SQLite serialises writes at the file level and ignores SELECT ... FOR UPDATE, "
        "so it can neither exercise nor refute the row lock. Run the suite against "
        "Postgres (DATABASE_URL=postgres://...) to assert this guarantee for real."
    ),
)


@requires_row_locking
def test_concurrent_check_ins_never_collide_on_a_token_number(doctor, patients, receptionist):
    """
    The reason `QueueSequence` exists. Several desks checking patients in at the
    same instant must produce distinct, gapless token numbers.

    Skipped on SQLite — see the marker above. The invariant it guards is also
    covered structurally by `test_token_numbering_is_gapless_and_unique` and by
    the unique constraint on (department, queue_date, token_number).
    """
    appointments = [
        _appointment(doctor, patient, minutes_from_now=30 + i)
        for i, patient in enumerate(patients)
    ]

    def run(appointment):
        from django.db import connection

        try:
            _, entry = check_in(appointment, actor=receptionist)
            return entry.token_number
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=len(appointments)) as pool:
        numbers = sorted(n for n in pool.map(run, appointments) if n)

    assert len(numbers) == len(set(numbers)), "a token number was handed out twice"
    assert numbers == list(range(1, len(numbers) + 1)), "token numbering has a gap"


def test_token_numbering_is_gapless_and_unique(doctor, second_doctor, patients, receptionist):
    """
    Numbering is per department-day, not per doctor: two doctors in Cardiology
    draw from one pot, because the patient reads "CARD-007" off a shared board.
    """
    for index, patient in enumerate(patients[:4]):
        target = doctor if index % 2 == 0 else second_doctor
        check_in(_appointment(target, patient, minutes_from_now=30 + index), actor=receptionist)

    numbers = sorted(
        QueueEntry.objects.filter(
            department=doctor.department, queue_date=timezone.localdate()
        ).values_list("token_number", flat=True)
    )
    assert numbers == [1, 2, 3, 4]


def test_the_database_refuses_a_duplicate_token_number(doctor, patient, receptionist):
    """Belt and braces behind the sequence lock."""
    from django.db import IntegrityError, transaction

    _, entry = check_in(_appointment(doctor, patient), actor=receptionist)
    clone = _appointment(doctor, patient, minutes_from_now=90)
    with pytest.raises(IntegrityError), transaction.atomic():
        QueueEntry.objects.create(
            appointment=clone, department=doctor.department, doctor=doctor,
            token_number=entry.token_number, token_code=entry.token_code,
            queue_date=entry.queue_date,
        )


# ------------------------------------------------------------------ ordering
def test_an_emergency_goes_to_the_front_without_renumbering(doctor, patients, receptionist):
    """
    The slip in a patient's hand must not change meaning. Escalation reorders
    service, not token numbers.
    """
    entries = []
    for index, patient in enumerate(patients[:3]):
        _, entry = check_in(_appointment(doctor, patient, minutes_from_now=30 + index),
                            actor=receptionist)
        entries.append(entry)

    last = entries[-1]
    set_priority(last, 2, actor=receptionist)
    last.refresh_from_db()
    assert last.token_code == "CARD-003", "the printed token changed"

    served_first = QueueEntry.objects.filter(doctor=doctor).open().in_service_order().first()
    assert served_first.id == last.id


def test_call_next_takes_the_head_of_the_line(doctor, patients, receptionist):
    for index, patient in enumerate(patients[:3]):
        check_in(_appointment(doctor, patient, minutes_from_now=30 + index), actor=receptionist)

    called = call_next(doctor, actor=doctor.user)
    assert called.token_code == "CARD-001"
    assert called.status == QueueStatus.CALLED
    assert called.called_at is not None


def test_call_next_refuses_while_someone_is_already_called(doctor, patients, receptionist):
    """Two consoles must not call two people into the same room."""
    for index, patient in enumerate(patients[:2]):
        check_in(_appointment(doctor, patient, minutes_from_now=30 + index), actor=receptionist)

    call_next(doctor, actor=doctor.user)
    with pytest.raises(QueueConflict, match="already"):
        call_next(doctor, actor=doctor.user)


def test_call_next_returns_nothing_on_an_empty_queue(doctor):
    assert call_next(doctor, actor=doctor.user) is None


def test_skip_then_requeue_puts_the_patient_back(doctor, patients, receptionist):
    _, entry = check_in(_appointment(doctor, patients[0]), actor=receptionist)
    call_next(doctor, actor=doctor.user)
    entry.refresh_from_db()

    skip(entry, actor=doctor.user, note="Not at the door")
    entry.refresh_from_db()
    assert entry.status == QueueStatus.SKIPPED

    requeue(entry, actor=receptionist, to_front=True)
    entry.refresh_from_db()
    assert entry.status == QueueStatus.WAITING
    assert entry.priority == 1


def test_recall_counts_attempts_without_changing_status(doctor, patients, receptionist):
    check_in(_appointment(doctor, patients[0]), actor=receptionist)
    entry = call_next(doctor, actor=doctor.user)
    recall(entry, actor=doctor.user)
    entry.refresh_from_db()
    assert entry.recall_count == 1
    assert entry.status == QueueStatus.CALLED


def test_recall_is_refused_for_a_waiting_token(doctor, patients, receptionist):
    _, entry = check_in(_appointment(doctor, patients[0]), actor=receptionist)
    with pytest.raises(DomainError):
        recall(entry, actor=doctor.user)


def test_completing_closes_the_appointment_too(doctor, patients, receptionist):
    appointment = _appointment(doctor, patients[0])
    _, entry = check_in(appointment, actor=receptionist)
    entry = call_next(doctor, actor=doctor.user)
    start_consultation(entry, actor=doctor.user)
    complete(entry, actor=doctor.user)

    entry.refresh_from_db()
    appointment.refresh_from_db()
    assert entry.status == QueueStatus.COMPLETED
    assert appointment.status == AppointmentStatus.COMPLETED


def test_completing_a_called_token_starts_it_implicitly(doctor, patients, receptionist):
    """Doctors routinely finish a patient without pressing 'start' first."""
    _, entry = check_in(_appointment(doctor, patients[0]), actor=receptionist)
    entry = call_next(doctor, actor=doctor.user)
    complete(entry, actor=doctor.user)
    entry.refresh_from_db()
    assert entry.status == QueueStatus.COMPLETED
    assert entry.started_at is not None


def test_a_waiting_token_cannot_jump_to_completed(doctor, patients, receptionist):
    _, entry = check_in(_appointment(doctor, patients[0]), actor=receptionist)
    with pytest.raises(InvalidTransition):
        complete(entry, actor=doctor.user)


# ------------------------------------------------------------------ estimates
def test_estimate_grows_with_the_line(doctor, patients, receptionist):
    first = estimate_wait_minutes(doctor, timezone.localdate())
    for index, patient in enumerate(patients[:3]):
        check_in(_appointment(doctor, patient, minutes_from_now=30 + index), actor=receptionist)
    later = estimate_wait_minutes(doctor, timezone.localdate())
    assert later > first


def test_measured_pace_overrides_the_declared_average(doctor, patients, receptionist):
    """
    A board that promises the declared 20 minutes while the doctor actually takes
    40 is worse than no board. Once there is history, the measurement wins.
    """
    assert pace_for(doctor) == 20.0  # declared, no history yet

    now = timezone.now()
    for index, patient in enumerate(patients[:4]):
        appointment = _appointment(doctor, patient, minutes_from_now=30 + index)
        _, entry = check_in(appointment, actor=receptionist)
        QueueEntry.objects.filter(pk=entry.pk).update(
            status=QueueStatus.COMPLETED,
            started_at=now - dt.timedelta(minutes=60),
            completed_at=now - dt.timedelta(minutes=20),  # 40 minutes each
        )

    from django.core.cache import cache

    cache.clear()
    assert median_consultation_minutes(doctor.id) == pytest.approx(40, abs=1)
    assert pace_for(doctor) == pytest.approx(40, abs=1)


def test_fewer_than_three_samples_is_treated_as_noise(doctor, patients, receptionist):
    now = timezone.now()
    for index, patient in enumerate(patients[:2]):
        _, entry = check_in(_appointment(doctor, patient, minutes_from_now=30 + index),
                            actor=receptionist)
        QueueEntry.objects.filter(pk=entry.pk).update(
            status=QueueStatus.COMPLETED,
            started_at=now - dt.timedelta(minutes=90),
            completed_at=now - dt.timedelta(minutes=30),
        )
    from django.core.cache import cache

    cache.clear()
    assert median_consultation_minutes(doctor.id) is None
    assert pace_for(doctor) == 20.0


def test_positions_are_one_based_and_zero_while_being_seen(doctor, patients, receptionist):
    from apps.queues.services import annotate_positions

    for index, patient in enumerate(patients[:3]):
        check_in(_appointment(doctor, patient, minutes_from_now=30 + index), actor=receptionist)
    entry = call_next(doctor, actor=doctor.user)
    start_consultation(entry, actor=doctor.user)

    rows = list(QueueEntry.objects.filter(doctor=doctor).open().with_related().in_service_order())
    annotate_positions(rows)
    by_token = {r.token_code: r.position for r in rows}
    assert by_token["CARD-001"] == 0
    assert by_token["CARD-002"] == 1
    assert by_token["CARD-003"] == 2


# ------------------------------------------------------------------ snapshot
def test_snapshot_counts_and_hides_full_patient_names(doctor, patients, receptionist):
    for index, patient in enumerate(patients[:3]):
        check_in(_appointment(doctor, patient, minutes_from_now=30 + index), actor=receptionist)
    entry = call_next(doctor, actor=doctor.user)
    start_consultation(entry, actor=doctor.user)

    snapshot = queue_snapshot(doctor.department, use_cache=False)
    assert snapshot["counts"]["waiting"] == 2
    assert snapshot["counts"]["in_consultation"] == 1
    assert snapshot["now_serving"][0]["token_code"] == "CARD-001"

    # A screen in a public waiting room shows a first name and an initial only.
    shown = snapshot["now_serving"][0]["patient_display"]
    assert shown != patients[0].full_name
    assert shown.startswith(patients[0].full_name.split()[0])
