"""
API-level tests: authentication, and the row scoping that stops one patient
reading another's record.
"""

from __future__ import annotations

import datetime as dt

import pytest
from django.utils import timezone

pytestmark = pytest.mark.django_db

V1 = "/api/v1"


# ------------------------------------------------------------------ auth
def test_register_returns_tokens_and_the_user(api):
    response = api.post(
        f"{V1}/auth/register/",
        {
            "email": "New.Person@Example.com",
            "full_name": "New Person",
            "phone": "+91 90000 00009",
            "password": "str0ngpassword!",
            "password_confirm": "str0ngpassword!",
        },
        format="json",
    )
    assert response.status_code == 201, response.data
    assert response.data["access"] and response.data["refresh"]
    assert response.data["user"]["role"] == "PATIENT"
    # Emails are normalised, so the same address cannot be registered twice by case.
    assert response.data["user"]["email"] == "new.person@example.com"
    assert response.data["user"]["patient_profile"]["mrn"].startswith("P-")


def test_register_rejects_mismatched_passwords(api):
    response = api.post(
        f"{V1}/auth/register/",
        {
            "email": "x@example.com", "full_name": "X",
            "password": "str0ngpassword!", "password_confirm": "something-else",
        },
        format="json",
    )
    assert response.status_code == 400
    assert "password_confirm" in response.data["field_errors"]


def test_register_cannot_choose_a_privileged_role(api):
    """Self-registration always creates a patient, whatever the payload claims."""
    response = api.post(
        f"{V1}/auth/register/",
        {
            "email": "sneaky@example.com", "full_name": "Sneaky",
            "password": "str0ngpassword!", "password_confirm": "str0ngpassword!",
            "role": "ADMIN", "is_staff": True, "is_superuser": True,
        },
        format="json",
    )
    assert response.status_code == 201
    assert response.data["user"]["role"] == "PATIENT"
    assert response.data["user"]["is_superuser"] is False


def test_login_returns_the_user_with_the_tokens(api, patient):
    response = api.post(
        f"{V1}/auth/login/", {"email": patient.email, "password": "pass12345"}, format="json"
    )
    assert response.status_code == 200, response.data
    assert response.data["user"]["id"] == patient.id
    assert "permissions" in response.data["user"]


def test_login_does_not_reveal_whether_an_account_exists(api, patient):
    """Both failures must look identical, or the endpoint enumerates accounts."""
    wrong_password = api.post(
        f"{V1}/auth/login/", {"email": patient.email, "password": "nope"}, format="json"
    )
    no_account = api.post(
        f"{V1}/auth/login/", {"email": "ghost@test.local", "password": "nope"}, format="json"
    )
    assert wrong_password.status_code == no_account.status_code == 400
    assert wrong_password.data["detail"] == no_account.data["detail"]


def test_inactive_account_is_told_plainly(api, patient):
    patient.is_active = False
    patient.save(update_fields=["is_active"])
    response = api.post(
        f"{V1}/auth/login/", {"email": patient.email, "password": "pass12345"}, format="json"
    )
    assert response.status_code == 400
    assert "deactivated" in response.data["detail"]


def test_me_requires_authentication(api):
    assert api.get(f"{V1}/auth/me/").status_code == 401


def test_permission_flags_match_the_role(auth, patient, admin_user, doctor):
    assert auth(patient).get(f"{V1}/auth/me/").data["permissions"]["manage_queue"] is False
    assert auth(admin_user).get(f"{V1}/auth/me/").data["permissions"]["manage_queue"] is True
    assert auth(doctor.user).get(f"{V1}/auth/me/").data["permissions"]["serve_queue"] is True


# ------------------------------------------------------------------ public reads
def test_departments_are_readable_without_signing_in(api, department):
    response = api.get(f"{V1}/catalog/departments/")
    assert response.status_code == 200
    assert response.data["results"][0]["code"] == "CARD"


def test_anonymous_callers_cannot_create_a_department(api):
    response = api.post(f"{V1}/catalog/departments/", {"name": "X", "code": "XX"}, format="json")
    assert response.status_code in (401, 403)


def test_doctor_directory_hides_licence_numbers_from_the_public(api, auth, doctor, admin_user):
    public = api.get(f"{V1}/accounts/doctors/").data["results"][0]
    assert "license_number" not in public

    staff = auth(admin_user).get(f"{V1}/accounts/doctors/").data["results"][0]
    assert staff["license_number"] == "LIC-1"


def test_display_board_needs_no_credentials(api, department):
    response = api.get(f"{V1}/queues/board/", {"department": "CARD"})
    assert response.status_code == 200
    assert response.data["counts"]["waiting"] == 0


def test_availability_is_public_and_shaped_for_the_booking_ui(api, doctor, tomorrow):
    response = api.get(
        f"{V1}/scheduling/availability/", {"doctor": doctor.id, "date": tomorrow.isoformat()}
    )
    assert response.status_code == 200
    assert response.data["is_working_day"] is True
    assert response.data["slots"][0]["start"] == "09:00"


# ------------------------------------------------------------------ scoping
def test_a_patient_sees_only_their_own_appointments(auth, doctor, patient, other_patient, tomorrow):
    from apps.appointments.services import book

    mine = book(patient=patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    theirs = book(patient=other_patient, doctor=doctor, date=tomorrow, start=dt.time(9, 20))

    response = auth(patient).get(f"{V1}/appointments/")
    codes = [row["code"] for row in response.data["results"]]
    assert codes == [mine.code]
    assert theirs.code not in codes


def test_a_patient_cannot_fetch_another_patients_appointment(auth, doctor, patient,
                                                             other_patient, tomorrow):
    from apps.appointments.services import book

    theirs = book(patient=other_patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    response = auth(patient).get(f"{V1}/appointments/{theirs.id}/")
    assert response.status_code == 404  # not 403: existence itself is not disclosed


def test_a_doctor_sees_only_their_own_list(auth, doctor, second_doctor, patients, tomorrow):
    from apps.appointments.services import book

    mine = book(patient=patients[0], doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    other = book(patient=patients[1], doctor=second_doctor, date=tomorrow, start=dt.time(9, 0))

    codes = [r["code"] for r in auth(doctor.user).get(f"{V1}/appointments/").data["results"]]
    assert mine.code in codes
    assert other.code not in codes


def test_front_desk_sees_everything(auth, receptionist, doctor, patients, tomorrow):
    from apps.appointments.services import book

    book(patient=patients[0], doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    book(patient=patients[1], doctor=doctor, date=tomorrow, start=dt.time(9, 20))
    assert auth(receptionist).get(f"{V1}/appointments/").data["count"] == 2


def test_patients_list_is_closed_to_patients(auth, patient):
    """Otherwise the search endpoint is a patient directory leak."""
    assert auth(patient).get(f"{V1}/accounts/patients/").status_code == 403


def test_patients_list_is_open_to_staff(auth, receptionist, patient):
    response = auth(receptionist).get(f"{V1}/accounts/patients/", {"search": "Ravi"})
    assert response.status_code == 200
    assert response.data["count"] == 1


# ------------------------------------------------------------------ booking
def test_a_patient_books_for_themselves(auth, doctor, patient, tomorrow):
    response = auth(patient).post(
        f"{V1}/appointments/",
        {
            "doctor": doctor.id, "date": tomorrow.isoformat(), "start": "09:00",
            "reason": "Chest tightness",
        },
        format="json",
    )
    assert response.status_code == 201, response.data
    assert response.data["patient"]["id"] == patient.id
    assert response.data["status"] == "PENDING"


def test_a_patient_cannot_book_on_someone_elses_behalf(auth, doctor, patient,
                                                       other_patient, tomorrow):
    response = auth(patient).post(
        f"{V1}/appointments/",
        {"doctor": doctor.id, "date": tomorrow.isoformat(), "start": "09:00",
         "patient": other_patient.id},
        format="json",
    )
    assert response.status_code == 403


def test_reception_can_book_for_a_patient(auth, receptionist, doctor, patient, tomorrow):
    response = auth(receptionist).post(
        f"{V1}/appointments/",
        {"doctor": doctor.id, "date": tomorrow.isoformat(), "start": "09:00",
         "patient": patient.id, "source": "PHONE"},
        format="json",
    )
    assert response.status_code == 201, response.data
    assert response.data["source"] == "PHONE"
    assert response.data["status"] == "CONFIRMED"


def test_double_booking_through_the_api_returns_409(auth, doctor, patient,
                                                    other_patient, tomorrow):
    auth(patient).post(
        f"{V1}/appointments/",
        {"doctor": doctor.id, "date": tomorrow.isoformat(), "start": "09:00"},
        format="json",
    )
    from rest_framework.test import APIClient

    client = APIClient()
    client.force_authenticate(user=other_patient)
    response = client.post(
        f"{V1}/appointments/",
        {"doctor": doctor.id, "date": tomorrow.isoformat(), "start": "09:00"},
        format="json",
    )
    assert response.status_code == 409
    assert response.data["code"] == "slot_unavailable"


def test_status_cannot_be_set_directly(auth, doctor, patient, tomorrow):
    """The lifecycle is only reachable through the action endpoints."""
    from apps.appointments.services import book

    appointment = book(patient=patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    response = auth(patient).patch(
        f"{V1}/appointments/{appointment.id}/", {"status": "COMPLETED"}, format="json"
    )
    appointment.refresh_from_db()
    assert appointment.status != "COMPLETED"
    assert response.status_code in (200, 400, 405)


def test_a_patient_cannot_check_themselves_in(auth, doctor, patient):
    from apps.appointments.models import Appointment, AppointmentStatus

    appointment = Appointment.objects.create(
        patient=patient, doctor=doctor, department=doctor.department,
        scheduled_date=timezone.localdate(), scheduled_start=dt.time(9, 0),
        scheduled_end=dt.time(9, 20), status=AppointmentStatus.CONFIRMED,
    )
    assert auth(patient).post(f"{V1}/appointments/{appointment.id}/check-in/").status_code == 403


def test_cancelling_an_appointment_is_allowed_for_its_owner(auth, doctor, patient, tomorrow):
    from apps.appointments.services import book

    appointment = book(patient=patient, doctor=doctor, date=tomorrow, start=dt.time(9, 0))
    response = auth(patient).post(
        f"{V1}/appointments/{appointment.id}/cancel/", {"reason": "Away that week"}, format="json"
    )
    assert response.status_code == 200
    assert response.data["status"] == "CANCELLED"


# ------------------------------------------------------------------ queue API
def test_walk_in_registers_books_and_issues_a_token_in_one_call(
    auth, receptionist, doctor, on_duty_now
):
    on_duty_now(doctor)
    response = auth(receptionist).post(
        f"{V1}/queues/entries/walk-in/",
        {
            "doctor": doctor.id, "full_name": "Walk In Person",
            "email": "walkin@example.com", "phone": "+91 90000 00077",
            "reason": "Sudden chest pain", "priority": 1,
        },
        format="json",
    )
    assert response.status_code == 201, response.data
    assert response.data["queue_entry"]["token_code"].startswith("CARD-")
    assert response.data["appointment"]["source"] == "WALK_IN"
    assert response.data["patient"]["mrn"].startswith("P-")


def test_a_patient_cannot_advance_a_queue(auth, patient, doctor):
    response = auth(patient).post(
        f"{V1}/queues/entries/call-next/", {"doctor": doctor.id}, format="json"
    )
    assert response.status_code == 403


def test_a_doctor_cannot_advance_another_doctors_queue(auth, doctor, second_doctor):
    response = auth(doctor.user).post(
        f"{V1}/queues/entries/call-next/", {"doctor": second_doctor.id}, format="json"
    )
    assert response.status_code == 403


def test_call_next_on_an_empty_queue_is_204_not_an_error(auth, doctor):
    response = auth(doctor.user).post(f"{V1}/queues/entries/call-next/", {}, format="json")
    assert response.status_code == 204


def test_my_token_tells_the_patient_where_they_stand(auth, receptionist, doctor, patients):
    from apps.appointments.models import Appointment, AppointmentStatus
    from apps.appointments.services import check_in

    for index, patient in enumerate(patients[:3]):
        appointment = Appointment.objects.create(
            patient=patient, doctor=doctor, department=doctor.department,
            scheduled_date=timezone.localdate(),
            scheduled_start=dt.time(9, index * 20 % 60),
            scheduled_end=dt.time(23, 59), status=AppointmentStatus.CONFIRMED,
        )
        check_in(appointment, actor=receptionist)

    response = auth(patients[2]).get(f"{V1}/queues/entries/my-token/")
    assert response.status_code == 200
    entry = response.data["entry"]
    assert entry["token_code"] == "CARD-003"
    assert entry["position"] == 3
    assert entry["people_ahead"] == 2


def test_my_token_is_empty_when_not_checked_in(auth, patient):
    response = auth(patient).get(f"{V1}/queues/entries/my-token/")
    assert response.data["entry"] is None


# ------------------------------------------------------------------ dashboards
def test_admin_dashboard_is_admin_only(auth, patient, admin_user):
    assert auth(patient).get(f"{V1}/dashboard/admin/").status_code == 403
    response = auth(admin_user).get(f"{V1}/dashboard/admin/")
    assert response.status_code == 200
    assert "headline" in response.data and "appointment_trend" in response.data


def test_my_dashboard_adapts_to_the_role(auth, patient, doctor, admin_user):
    assert auth(patient).get(f"{V1}/dashboard/").data["role"] == "PATIENT"
    assert "summary" in auth(doctor.user).get(f"{V1}/dashboard/").data
    assert "headline" in auth(admin_user).get(f"{V1}/dashboard/").data


# ------------------------------------------------------------------ errors
def test_errors_use_one_envelope(auth, patient, doctor, tomorrow):
    response = auth(patient).post(
        f"{V1}/appointments/",
        {"doctor": doctor.id, "date": tomorrow.isoformat(), "start": "20:00"},
        format="json",
    )
    assert response.status_code == 409
    assert set(response.data) >= {"detail", "code", "field_errors"}


def test_health_and_readiness_probes(api):
    assert api.get("/healthz").status_code == 200
    body = api.get("/readyz").data
    assert body["status"] == "ready"
    assert body["checks"]["database"] == "ok"


# --------------------------------------------------------------------- queue role split
@pytest.mark.django_db
class TestQueueRoleSplit:
    """
    Who may advance a queue, and how far.

    Reception runs the line; the doctor runs the room. The UI hides what each
    cannot do, but the server is what makes it true.
    """

    def test_reception_can_call_but_not_start_or_complete(
        self, api, receptionist, waiting_entry
    ):
        from apps.queues.models import QueueStatus

        api.force_authenticate(receptionist)

        called = api.post(f"/api/v1/queues/entries/{waiting_entry.id}/call/")
        assert called.status_code == 200, called.data
        assert called.data["status"] == "CALLED"

        started = api.post(f"/api/v1/queues/entries/{waiting_entry.id}/start/")
        assert started.status_code == 403
        assert "only the doctor" in started.data["detail"].lower()

        finished = api.post(f"/api/v1/queues/entries/{waiting_entry.id}/complete/")
        assert finished.status_code == 403

        # The refusal must not have moved the token.
        waiting_entry.refresh_from_db()
        assert waiting_entry.status == QueueStatus.CALLED

    def test_reception_keeps_the_queue_management_actions(self, api, receptionist, waiting_entry):
        api.force_authenticate(receptionist)
        assert api.post(
            f"/api/v1/queues/entries/{waiting_entry.id}/set-priority/",
            {"priority": 1},
            format="json",
        ).status_code == 200
        assert api.post(
            f"/api/v1/queues/entries/{waiting_entry.id}/skip/",
            {"note": "stepped out"},
            format="json",
        ).status_code == 200
        assert api.post(
            f"/api/v1/queues/entries/{waiting_entry.id}/requeue/",
            {"to_front": True},
            format="json",
        ).status_code == 200

    def test_the_doctor_whose_queue_it_is_can_start_and_complete(
        self, api, doctor, waiting_entry
    ):
        api.force_authenticate(doctor.user)
        assert api.post(f"/api/v1/queues/entries/{waiting_entry.id}/call/").status_code == 200
        started = api.post(f"/api/v1/queues/entries/{waiting_entry.id}/start/")
        assert started.status_code == 200, started.data
        assert started.data["status"] == "IN_CONSULTATION"
        done = api.post(
            f"/api/v1/queues/entries/{waiting_entry.id}/complete/",
            {"note": "seen"},
            format="json",
        )
        assert done.status_code == 200
        assert done.data["status"] == "COMPLETED"

    def test_an_administrator_may_close_a_token_left_open(self, api, admin_user, waiting_entry):
        """Someone has to be able to tidy up after a doctor who went home."""
        api.force_authenticate(admin_user)
        api.post(f"/api/v1/queues/entries/{waiting_entry.id}/call/")
        assert api.post(f"/api/v1/queues/entries/{waiting_entry.id}/start/").status_code == 200
        assert api.post(f"/api/v1/queues/entries/{waiting_entry.id}/complete/").status_code == 200
