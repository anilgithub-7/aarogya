"""Shared fixtures. Everything is built through the real services or managers."""

from __future__ import annotations

import datetime as dt

import pytest
from django.utils import timezone
from rest_framework.test import APIClient


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def department(db):
    from apps.catalog.models import Department

    return Department.objects.create(name="Cardiology", code="CARD", color="#0d9488")


@pytest.fixture
def room(db, department):
    from apps.catalog.models import Room

    return Room.objects.create(department=department, name="Room 101")


@pytest.fixture
def admin_user(db):
    from apps.accounts.models import Role, User

    return User.objects.create_user(
        email="admin@test.local", password="pass12345", full_name="Admin One", role=Role.ADMIN
    )


@pytest.fixture
def receptionist(db):
    from apps.accounts.models import Role, StaffProfile, User

    user = User.objects.create_user(
        email="desk@test.local", password="pass12345", full_name="Desk One",
        role=Role.RECEPTIONIST,
    )
    StaffProfile.objects.create(user=user, designation="Front desk")
    return user


@pytest.fixture
def doctor(db, department, room):
    """A doctor who holds clinic every day 09:00–17:00 in 20-minute slots."""
    from apps.accounts.models import DoctorProfile, Role, User
    from apps.scheduling.models import DoctorSchedule

    user = User.objects.create_user(
        email="doc@test.local", password="pass12345", full_name="Asha Rao", role=Role.DOCTOR
    )
    profile = DoctorProfile.objects.create(
        user=user, department=department, room=room,
        specialization="Cardiology", license_number="LIC-1",
        consultation_fee=500, slot_duration_minutes=20, avg_consultation_minutes=20,
    )
    for weekday in range(7):
        DoctorSchedule.objects.create(
            doctor=profile, weekday=weekday,
            start_time=dt.time(9, 0), end_time=dt.time(17, 0), room=room,
        )
    return profile


@pytest.fixture
def second_doctor(db, department, room):
    from apps.accounts.models import DoctorProfile, Role, User
    from apps.scheduling.models import DoctorSchedule

    user = User.objects.create_user(
        email="doc2@test.local", password="pass12345", full_name="Bimal Shah", role=Role.DOCTOR
    )
    profile = DoctorProfile.objects.create(
        user=user, department=department, room=room,
        specialization="Cardiology", license_number="LIC-2",
        consultation_fee=400, slot_duration_minutes=20, avg_consultation_minutes=20,
    )
    for weekday in range(7):
        DoctorSchedule.objects.create(
            doctor=profile, weekday=weekday, start_time=dt.time(9, 0), end_time=dt.time(17, 0)
        )
    return profile


@pytest.fixture
def patient(db):
    from apps.accounts.models import PatientProfile, Role, User

    user = User.objects.create_user(
        email="pat@test.local", password="pass12345", full_name="Ravi Kumar",
        phone="+91 90000 00001", role=Role.PATIENT,
    )
    PatientProfile.objects.create(user=user)
    return user


@pytest.fixture
def other_patient(db):
    from apps.accounts.models import PatientProfile, Role, User

    user = User.objects.create_user(
        email="pat2@test.local", password="pass12345", full_name="Sita Devi", role=Role.PATIENT
    )
    PatientProfile.objects.create(user=user)
    return user


@pytest.fixture
def patients(db):
    from apps.accounts.models import PatientProfile, Role, User

    out = []
    for i in range(6):
        user = User.objects.create_user(
            email=f"bulk{i}@test.local", password="pass12345",
            full_name=f"Patient {i}", phone=f"+91 90000 1000{i}", role=Role.PATIENT,
        )
        PatientProfile.objects.create(user=user)
        out.append(user)
    return out


@pytest.fixture
def tomorrow():
    return timezone.localdate() + dt.timedelta(days=1)


@pytest.fixture
def auth(api):
    """Authenticate the client as a given user and return the client."""

    def _auth(user):
        api.force_authenticate(user=user)
        return api

    return _auth


@pytest.fixture
def waiting_entry(db, doctor, patient, receptionist):
    """One patient checked in and waiting, built through the real services."""
    from apps.appointments.models import Appointment, AppointmentStatus
    from apps.appointments.services import check_in

    appointment = Appointment.objects.create(
        patient=patient,
        doctor=doctor,
        department=doctor.department,
        scheduled_date=timezone.localdate(),
        scheduled_start=dt.time(9, 0),
        scheduled_end=dt.time(9, 20),
        status=AppointmentStatus.CONFIRMED,
    )
    # check_in hands back both halves of what it changed; the token is the
    # second.
    _appointment, entry = check_in(appointment, actor=receptionist)
    return entry


@pytest.fixture
def on_duty_now(db):
    """
    Re-cut a doctor's clinic so it is open at this very moment.

    Walk-in tests ask for "the next free slot today", which depends on the wall
    clock: the standard 09:00–17:00 fixture has nothing left after five in the
    afternoon, and a test that passes before lunch and fails after it is worse
    than no test. This pins the clinic around now instead of freezing time, so
    the real availability service is still the thing under test.
    """

    def _open(doctor, hours: int = 3):
        from apps.scheduling.models import DoctorSchedule

        now = timezone.localtime()
        start = now.replace(minute=0, second=0, microsecond=0) - dt.timedelta(hours=1)
        end = start + dt.timedelta(hours=hours + 1)
        # Keep the window inside the day it belongs to.
        if end.date() != start.date():
            end = start.replace(hour=23, minute=59)

        DoctorSchedule.objects.filter(doctor=doctor).hard_delete()
        DoctorSchedule.objects.create(
            doctor=doctor,
            weekday=now.weekday(),
            start_time=start.time(),
            end_time=end.time(),
            room=doctor.room,
        )
        return doctor

    return _open
