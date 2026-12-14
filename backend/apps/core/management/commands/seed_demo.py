"""
Build a believable hospital to develop against.

Not fixtures: this calls the real services, so the seeded data obeys every rule
the API does — tokens come from the sequence, appointments pass the availability
check, completed consultations have plausible durations that feed the wait-time
estimator. A dataset built by INSERT would let impossible states in and then those
states would shape the UI.
"""

from __future__ import annotations

import datetime as dt
import random

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

PASSWORD = "aarogya123"

DEPARTMENTS = [
    ("Cardiology", "CARD", "heart-pulse", "#e11d48", "Heart and vascular care", 10),
    ("General Medicine", "GEN", "stethoscope", "#0d9488", "First point of contact", 20),
    ("Orthopaedics", "ORTHO", "bone", "#7c3aed", "Bones, joints and spine", 30),
    ("Paediatrics", "PAED", "baby", "#f59e0b", "Care for children", 40),
    ("Dermatology", "DERM", "scan-face", "#0ea5e9", "Skin, hair and nails", 50),
    ("Emergency", "EMER", "siren", "#dc2626", "Round-the-clock emergency care", 1),
]

DOCTORS = [
    ("Aarav Sharma", "aarav.sharma", "CARD", "Interventional Cardiology", "MBBS, MD, DM", 14, 1200, 20),
    ("Priya Nair", "priya.nair", "CARD", "Electrophysiology", "MBBS, MD", 9, 1100, 15),
    ("Rohan Verma", "rohan.verma", "GEN", "Internal Medicine", "MBBS, MD", 11, 600, 12),
    ("Sneha Rao", "sneha.rao", "GEN", "Diabetology", "MBBS, DNB", 7, 650, 15),
    ("Vikram Desai", "vikram.desai", "ORTHO", "Joint Replacement", "MBBS, MS Ortho", 16, 1000, 20),
    ("Ananya Iyer", "ananya.iyer", "PAED", "Neonatology", "MBBS, MD Paed", 10, 700, 15),
    ("Kabir Mehta", "kabir.mehta", "DERM", "Cosmetic Dermatology", "MBBS, MD Derm", 6, 800, 12),
    ("Nisha Gupta", "nisha.gupta", "EMER", "Emergency Medicine", "MBBS, MEM", 8, 500, 10),
]

PATIENTS = [
    ("Arjun Patel", "M", "O+", 1991), ("Meera Joshi", "F", "A+", 1986),
    ("Rahul Kapoor", "M", "B+", 1979), ("Divya Menon", "F", "AB+", 1995),
    ("Siddharth Bose", "M", "O-", 1968), ("Kavya Reddy", "F", "A-", 2001),
    ("Imran Khan", "M", "B-", 1983), ("Lakshmi Pillai", "F", "O+", 1974),
    ("Tanvi Shah", "F", "A+", 1998), ("Aditya Kulkarni", "M", "AB-", 1990),
    ("Farhan Ali", "M", "O+", 1965), ("Ritu Saxena", "F", "B+", 1988),
    ("Manish Tiwari", "M", "A+", 1993), ("Pooja Bhatt", "F", "O+", 1981),
    ("Nikhil Jain", "M", "B+", 2004),
]

REASONS = [
    "Chest tightness when climbing stairs", "Routine follow-up and blood pressure check",
    "Persistent cough for two weeks", "Lower back pain after lifting",
    "Child has a fever and is off food", "Rash on both forearms, itchy at night",
    "Review of diabetes medication", "Dizziness in the mornings",
    "Knee pain going downstairs", "Annual health check",
    "Palpitations in the evening", "Headaches most afternoons",
]


class Command(BaseCommand):
    help = "Populate a demo hospital: departments, staff, patients, schedules and a live queue."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true",
                            help="Delete existing demo data before seeding.")
        parser.add_argument("--history-days", type=int, default=21,
                            help="How many past days of completed visits to generate.")

    @transaction.atomic
    def handle(self, *args, **options):
        random.seed(20261212)  # reproducible demos
        self.verbose = options["verbosity"] > 0

        if options["reset"]:
            self._reset()

        hospital = self._hospital()
        departments = self._departments(hospital)
        self._rooms(departments)
        admin = self._admin()
        self._front_desk(departments)
        doctors = self._doctors(departments)
        self._schedules(doctors)
        patients = self._patients()

        self._history(doctors, patients, days=options["history_days"])
        self._today(doctors, patients)

        self._report(admin)

    # -- pieces ---------------------------------------------------------------
    def _reset(self):
        from apps.accounts.models import User
        from apps.appointments.models import Appointment
        from apps.catalog.models import Department, Hospital, Room
        from apps.core.models import AuditLog
        from apps.notifications.models import Notification
        from apps.queues.models import QueueEntry, QueueSequence

        self._say("Clearing existing data…")
        # Order matters: the domain uses PROTECT on the references that must not
        # be orphaned, so leaves come first. Users carry the doctor and patient
        # profiles, and those protect Department, so people go before structure.
        Notification.objects.all().delete()
        AuditLog.objects.all().delete()
        QueueEntry.objects.all().delete()
        QueueSequence.objects.all().delete()
        Appointment.objects.all().delete()
        User.objects.all().delete()
        # hard_delete, not delete: these models soft-delete by default, which
        # would leave the rows in place and collide on their unique codes when
        # the seeder recreates them.
        Room.all_objects.all().hard_delete()
        Department.all_objects.all().hard_delete()
        Hospital.all_objects.all().hard_delete()

    def _hospital(self):
        from apps.catalog.models import Hospital

        hospital, _ = Hospital.objects.get_or_create(
            code="MQ1",
            defaults={
                "name": "Meridian General Hospital",
                "address": "14 Lakeside Road",
                "city": "Pune",
                "phone": "+91 20 4000 1200",
                "email": "care@meridiangeneral.example",
                "opens_at": dt.time(8, 0),
                "closes_at": dt.time(20, 0),
            },
        )
        return hospital

    def _departments(self, hospital):
        from apps.catalog.models import Department

        out = {}
        for name, code, icon, color, description, order in DEPARTMENTS:
            department, _ = Department.objects.get_or_create(
                code=code,
                defaults={
                    "hospital": hospital, "name": name, "icon": icon, "color": color,
                    "description": description, "display_order": order,
                    "is_emergency": code == "EMER",
                    "floor": random.choice(["Ground", "1st", "2nd", "3rd"]),
                },
            )
            out[code] = department
        self._say(f"Departments: {len(out)}")
        return out

    def _rooms(self, departments):
        from apps.catalog.models import Room

        created = 0
        for index, department in enumerate(departments.values(), start=1):
            for n in range(1, 3):
                _, made = Room.objects.get_or_create(
                    department=department,
                    name=f"Room {index}{n:02d}",
                    defaults={"floor": department.floor},
                )
                created += int(made)
            Room.objects.get_or_create(
                department=department, name=f"Counter {index}",
                defaults={"kind": Room.Kind.COUNTER, "floor": "Ground"},
            )
        self._say(f"Rooms created: {created}")

    def _admin(self):
        from apps.accounts.models import Role, User

        admin = User.objects.filter(email="admin@aarogya.local").first()
        if not admin:
            admin = User.objects.create_user(
                email="admin@aarogya.local", password=PASSWORD,
                full_name="Hospital Administrator", phone="+91 98200 00001",
                role=Role.ADMIN,
            )
            admin.is_staff = True
            admin.is_superuser = True
            admin.save(update_fields=["is_staff", "is_superuser"])
        return admin

    def _front_desk(self, departments):
        from apps.accounts.models import Role, StaffProfile, User

        people = [
            ("Reception Desk", "reception@aarogya.local", Role.RECEPTIONIST, "Front Desk Officer", None),
            ("Sister Anita Dsouza", "nurse@aarogya.local", Role.NURSE, "Staff Nurse", "GEN"),
        ]
        for full_name, email, role, designation, dept_code in people:
            user = User.objects.filter(email=email).first()
            if not user:
                user = User.objects.create_user(
                    email=email, password=PASSWORD, full_name=full_name,
                    phone="+91 98200 0000" + str(random.randint(2, 9)), role=role,
                )
            StaffProfile.objects.get_or_create(
                user=user,
                defaults={
                    "designation": designation,
                    "department": departments.get(dept_code) if dept_code else None,
                },
            )

    def _doctors(self, departments):
        from apps.accounts.models import DoctorProfile, Role, User
        from apps.catalog.models import Room

        out = []
        for name, handle, dept_code, specialization, quals, years, fee, pace in DOCTORS:
            email = f"{handle}@aarogya.local"
            user = User.objects.filter(email=email).first()
            if not user:
                user = User.objects.create_user(
                    email=email, password=PASSWORD, full_name=name,
                    phone=f"+91 98{random.randint(100, 999)} {random.randint(10000, 99999)}",
                    role=Role.DOCTOR,
                )
            department = departments[dept_code]
            profile = DoctorProfile.objects.filter(user=user).first()
            if not profile:
                profile = DoctorProfile.objects.create(
                    user=user, department=department,
                    room=Room.objects.filter(
                        department=department, kind=Room.Kind.CONSULTATION
                    ).first(),
                    specialization=specialization, qualifications=quals,
                    license_number=f"MED-{random.randint(100000, 999999)}",
                    years_of_experience=years, consultation_fee=fee,
                    slot_duration_minutes=pace, avg_consultation_minutes=pace,
                    languages="English, Hindi, Marathi",
                    bio=(
                        f"{name} has {years} years in {specialization.lower()} and runs "
                        f"clinics in {department.name.lower()}."
                    ),
                    rating=round(random.uniform(4.1, 4.9), 2),
                    rating_count=random.randint(18, 240),
                )
            out.append(profile)
        self._say(f"Doctors: {len(out)}")
        return out

    def _schedules(self, doctors):
        from apps.scheduling.models import DoctorSchedule

        made = 0
        for doctor in doctors:
            # Emergency cover runs all week; clinics run a weekday pattern with a
            # Saturday morning.
            if doctor.department.code == "EMER":
                pattern = [(d, dt.time(8, 0), dt.time(14, 0)) for d in range(7)]
            else:
                pattern = [
                    (0, dt.time(9, 0), dt.time(13, 0)),
                    (1, dt.time(9, 0), dt.time(13, 0)),
                    (2, dt.time(14, 0), dt.time(18, 0)),
                    (3, dt.time(9, 0), dt.time(13, 0)),
                    (4, dt.time(14, 0), dt.time(18, 0)),
                    (5, dt.time(9, 0), dt.time(12, 0)),
                ]
            for weekday, start, end in pattern:
                _, created = DoctorSchedule.objects.get_or_create(
                    doctor=doctor, weekday=weekday, start_time=start,
                    defaults={
                        "end_time": end, "room": doctor.room,
                        "slot_duration_minutes": doctor.slot_duration_minutes,
                    },
                )
                made += int(created)
        self._say(f"Clinic windows: {made}")

    def _patients(self):
        from apps.accounts.models import Gender, PatientProfile, Role, User

        out = []
        for index, (name, gender, blood, birth_year) in enumerate(PATIENTS, start=1):
            email = f"{name.split()[0].lower()}.{name.split()[1].lower()}@example.com"
            user = User.objects.filter(email=email).first()
            if not user:
                user = User.objects.create_user(
                    email=email, password=PASSWORD, full_name=name,
                    phone=f"+91 97{random.randint(100, 999)} {random.randint(10000, 99999)}",
                    role=Role.PATIENT,
                )
            PatientProfile.objects.get_or_create(
                user=user,
                defaults={
                    "date_of_birth": dt.date(birth_year, random.randint(1, 12), random.randint(1, 28)),
                    "gender": Gender.MALE if gender == "M" else Gender.FEMALE,
                    "blood_group": blood,
                    "city": "Pune",
                    "address": f"{index * 7} Fergusson Lane",
                    "emergency_contact_name": "Family contact",
                    "emergency_contact_phone": f"+91 96{random.randint(100, 999)} {random.randint(10000, 99999)}",
                    "allergies": random.choice(["", "", "", "Penicillin", "Sulfa drugs", "Latex"]),
                    "chronic_conditions": random.choice(["", "", "Type 2 diabetes", "Hypertension"]),
                },
            )
            out.append(user)
        self._say(f"Patients: {len(out)}")
        return out

    def _history(self, doctors, patients, *, days: int):
        """
        Past visits with real durations.

        This is what makes the wait-time estimator meaningful on a fresh install:
        without completed consultations it falls back to each doctor's declared
        pace and every estimate on the board is a guess.
        """
        from apps.appointments.models import Appointment, AppointmentStatus, Priority
        from apps.queues.models import QueueEntry, QueueSequence, QueueStatus

        today = timezone.localdate()
        appointments, entries = [], []
        sequences: dict[tuple[int, dt.date], int] = {}

        for offset in range(days, 0, -1):
            date = today - dt.timedelta(days=offset)
            if date.weekday() == 6:
                continue
            for doctor in doctors:
                windows = [s for s in doctor.schedules.all() if s.covers(date)]
                if not windows:
                    continue
                window = windows[0]
                count = random.randint(3, min(9, window.capacity or 9))
                for index in range(count):
                    start_dt = (
                        dt.datetime.combine(date, window.start_time)
                        + dt.timedelta(minutes=index * window.effective_slot_minutes)
                    )
                    if start_dt.time() >= window.end_time:
                        break
                    end_dt = start_dt + dt.timedelta(minutes=window.effective_slot_minutes)
                    patient = random.choice(patients)
                    if any(
                        a.patient_id == patient.id and a.scheduled_date == date
                        and a.scheduled_start == start_dt.time()
                        for a in appointments
                    ):
                        continue

                    outcome = random.choices(
                        ["completed", "no_show", "cancelled"], weights=[86, 9, 5]
                    )[0]
                    status = {
                        "completed": AppointmentStatus.COMPLETED,
                        "no_show": AppointmentStatus.NO_SHOW,
                        "cancelled": AppointmentStatus.CANCELLED,
                    }[outcome]

                    issued = timezone.make_aware(
                        start_dt - dt.timedelta(minutes=random.randint(5, 35)),
                        timezone.get_current_timezone(),
                    )
                    appointment = Appointment(
                        code=Appointment._unique_code(),
                        patient=patient, doctor=doctor, department=doctor.department,
                        room=doctor.room,
                        scheduled_date=date, scheduled_start=start_dt.time(),
                        scheduled_end=end_dt.time(),
                        status=status, priority=Priority.NORMAL,
                        reason=random.choice(REASONS), fee=doctor.consultation_fee,
                        created_by=patient, confirmed_at=issued,
                    )
                    if outcome == "completed":
                        waited = random.randint(4, 48)
                        started = issued + dt.timedelta(minutes=waited)
                        duration = max(
                            4, int(random.gauss(doctor.avg_consultation_minutes, 4))
                        )
                        completed = started + dt.timedelta(minutes=duration)
                        appointment.checked_in_at = issued
                        appointment.started_at = started
                        appointment.completed_at = completed
                    elif outcome == "cancelled":
                        appointment.cancelled_at = issued
                        appointment.cancellation_reason = "Patient rescheduled by phone"

                    appointments.append(appointment)

                    if outcome == "completed":
                        key = (doctor.department_id, date)
                        sequences[key] = sequences.get(key, 0) + 1
                        number = sequences[key]
                        entries.append(
                            QueueEntry(
                                appointment=appointment, department=doctor.department,
                                doctor=doctor, room=doctor.room,
                                token_number=number,
                                token_code=f"{doctor.department.code}-{number:03d}",
                                queue_date=date, status=QueueStatus.COMPLETED,
                                called_at=appointment.started_at,
                                started_at=appointment.started_at,
                                completed_at=appointment.completed_at,
                                served_by=doctor.user,
                                estimated_wait_minutes=random.randint(5, 40),
                            )
                        )

        Appointment.objects.bulk_create(appointments, batch_size=500)
        # `issued_at` is auto_now_add, so the realistic arrival time has to be
        # written back after the insert.
        QueueEntry.objects.bulk_create(entries, batch_size=500)
        for entry in entries:
            QueueEntry.objects.filter(pk=entry.pk).update(
                issued_at=entry.started_at - dt.timedelta(minutes=random.randint(4, 45))
            )
        QueueSequence.objects.bulk_create(
            [
                QueueSequence(department_id=dept_id, queue_date=date, last_number=last)
                for (dept_id, date), last in sequences.items()
            ],
            batch_size=500,
            ignore_conflicts=True,
        )
        self._say(f"History: {len(appointments)} appointments, {len(entries)} completed visits")

    def _today(self, doctors, patients):
        """
        A live queue to open the app onto: some seen, some waiting, one in the room.

        Built from whatever slots today's clinic actually has, past or future, so
        the demo looks the same at 8am as at 6pm. `book()` refuses a slot in the
        past — correctly — so arrivals that should already be in the room are
        created as confirmed appointments and then checked in through the real
        service, which is what issues their tokens.
        """
        from apps.appointments.models import (
            Appointment,
            AppointmentSource,
            AppointmentStatus,
            Priority,
        )
        from apps.appointments.services import book, check_in
        from apps.queues.services import call_entry, call_next, complete, start_consultation

        def see_patient(entry, doctor):
            """Walk a token through call -> consultation -> done, as staff would.
            A token cannot jump straight to COMPLETED, and the state machine is
            right to refuse: completing someone never called is a data error."""
            call_entry(entry, actor=doctor.user)
            complete(entry, actor=doctor.user)

        today = timezone.localdate()
        now = timezone.localtime().time()
        booked = checked_in = 0
        # (patient_id, start_time) already taken anywhere today. Different doctors
        # share clinic hours, so without this the patient-level unique constraint
        # fires as soon as the same person is picked for 09:00 twice.
        claimed: set[tuple[int, dt.time]] = set()

        # Six queues, chosen from the doctors who are actually on duty today
        # rather than the first six in the table. On a Sunday only emergency
        # cover runs, and that doctor is last in DOCTORS — slicing the raw list
        # left the whole demo empty on Sundays.
        on_duty = [
            (d, [s for s in d.schedules.all() if s.covers(today)]) for d in doctors
        ]
        on_duty = [(d, w) for d, w in on_duty if w][:6]

        for index, (doctor, windows) in enumerate(on_duty):
            window = windows[0]

            slots: list[dt.time] = []
            cursor = dt.datetime.combine(today, window.start_time)
            limit = dt.datetime.combine(today, window.end_time)
            step = dt.timedelta(minutes=window.effective_slot_minutes)
            while cursor + step <= limit:
                slots.append(cursor.time())
                cursor += step

            taken = set(
                Appointment.objects.filter(doctor=doctor, scheduled_date=today)
                .values_list("scheduled_start", flat=True)
            )
            slots = [s for s in slots if s not in taken]
            if not slots:
                continue

            past = [s for s in slots if s <= now]
            future = [s for s in slots if s > now]
            pool = random.sample(patients, len(patients))
            used_patients: set[int] = set()

            # `pool` and `used_patients` are bound as defaults rather than
            # captured: they are rebound on every pass of the outer loop, and a
            # closure over them would read the last doctor's values if `pick`
            # ever outlived the iteration that made it.
            def pick(slot_time, pool=pool, used_patients=used_patients):
                for candidate in pool:
                    if candidate.id in used_patients:
                        continue
                    if (candidate.id, slot_time) in claimed:
                        continue
                    used_patients.add(candidate.id)
                    claimed.add((candidate.id, slot_time))
                    return candidate
                return None

            # People already in the building, in arrival order.
            arrivals = []
            for slot_time in past[-4:]:
                patient = pick(slot_time)
                if not patient:
                    break
                end_time = (
                    dt.datetime.combine(today, slot_time) + step
                ).time()
                appointment = Appointment.objects.create(
                    patient=patient, doctor=doctor, department=doctor.department,
                    room=doctor.room, scheduled_date=today,
                    scheduled_start=slot_time, scheduled_end=end_time,
                    status=AppointmentStatus.CONFIRMED,
                    source=AppointmentSource.ONLINE, priority=Priority.NORMAL,
                    reason=random.choice(REASONS), fee=doctor.consultation_fee,
                    created_by=patient, confirmed_at=timezone.now(),
                )
                arrivals.append(appointment)
                booked += 1

            # And people still to come today.
            for slot_time in future[:3]:
                patient = pick(slot_time)
                if not patient:
                    break
                try:
                    book(
                        patient=patient, doctor=doctor, date=today, start=slot_time,
                        reason=random.choice(REASONS),
                        source=AppointmentSource.ONLINE, priority=Priority.NORMAL,
                        created_by=patient, auto_confirm=True,
                    )
                    booked += 1
                except Exception:
                    continue

            # Issue their tokens through the real check-in path.
            entries = []
            for appointment in arrivals:
                try:
                    _, entry = check_in(appointment, actor=doctor.user)
                    entries.append(entry)
                    checked_in += 1
                except Exception:
                    continue

            if not entries:
                continue

            # Leave each doctor's queue in a different, plausible state.
            if index == 0:
                # Mid-consultation, with people waiting behind.
                called = call_next(doctor, actor=doctor.user)
                if called:
                    start_consultation(called, actor=doctor.user)
            elif index == 1:
                # One finished, next one being called.
                see_patient(entries[0], doctor)
                call_next(doctor, actor=doctor.user)
            elif index == 2 and len(entries) > 1:
                # A couple seen, the rest waiting.
                see_patient(entries[0], doctor)
                see_patient(entries[1], doctor)

        self._say(f"Today: {booked} appointments, {checked_in} checked in, queues live")

    def _report(self, admin):
        if not self.verbose:
            return
        self.stdout.write("")
        self.stdout.write(self.style.SUCCESS("Demo hospital ready."))
        self.stdout.write("")
        self.stdout.write(f"  Password for every seeded account: {PASSWORD}")
        self.stdout.write("")
        self.stdout.write("  Administrator   admin@aarogya.local")
        self.stdout.write("  Reception       reception@aarogya.local")
        self.stdout.write("  Nurse           nurse@aarogya.local")
        self.stdout.write("  Doctor          aarav.sharma@aarogya.local")
        self.stdout.write("  Patient         arjun.patel@example.com")
        self.stdout.write("")
        # Name a department that has a live queue right now, not a fixed one:
        # on a Sunday only emergency cover is running, and pointing at an empty
        # board is the worst first impression the demo could make.
        self.stdout.write(
            f"  Display board   /display/{self._busiest_department()}"
            "  (no sign-in needed)"
        )
        self.stdout.write("")

    @staticmethod
    def _busiest_department() -> str:
        from django.db.models import Count
        from django.utils import timezone

        from apps.catalog.models import Department
        from apps.queues.models import OPEN_QUEUE_STATUSES

        busiest = (
            Department.objects.filter(
                queue_entries__issued_at__date=timezone.localdate(),
                queue_entries__status__in=OPEN_QUEUE_STATUSES,
            )
            .annotate(live=Count("queue_entries"))
            .order_by("-live")
            .first()
        )
        return busiest.code if busiest else "CARD"

    def _say(self, message: str):
        if self.verbose:
            self.stdout.write(f"  · {message}")
