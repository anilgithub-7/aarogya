"""
Role-based permission classes.

The rule throughout: *who may call this endpoint* lives here, and *which rows they
see* lives in the viewset's `get_queryset`. Both are needed — a doctor allowed to
read appointments must still not read another doctor's.
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission


class RolePermission(BasePermission):
    """Base: subclass and set `allowed_roles`."""

    allowed_roles: tuple[str, ...] = ()
    message = "Your role does not have access to this resource."

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not (user and user.is_authenticated):
            return False
        if user.is_superuser:
            return True
        roles = getattr(view, "allowed_roles", None) or self.allowed_roles
        return not roles or user.role in roles


class IsAdmin(RolePermission):
    allowed_roles = ("ADMIN",)
    message = "Administrator access required."


class IsDoctor(RolePermission):
    allowed_roles = ("DOCTOR",)
    message = "Doctor access required."


class IsPatient(RolePermission):
    allowed_roles = ("PATIENT",)
    message = "Patient access required."


class IsFrontDesk(RolePermission):
    """Reception and nursing staff: the people who actually run the queue."""

    allowed_roles = ("ADMIN", "RECEPTIONIST", "NURSE")
    message = "Front-desk access required."


class IsClinicalStaff(RolePermission):
    allowed_roles = ("ADMIN", "DOCTOR", "RECEPTIONIST", "NURSE")
    message = "Staff access required."


class IsAdminOrReadOnly(BasePermission):
    """Catalog data: everyone signed in may read it, only admins may change it."""

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not (user and user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True
        return user.is_superuser or user.role == "ADMIN"


class IsOwnerOrStaff(BasePermission):
    """
    Object-level: the patient the record belongs to, the doctor attending it, or staff.
    Relies on the model exposing `patient_id` and optionally `doctor_id`.
    """

    message = "This record belongs to another patient."

    def has_object_permission(self, request, view, obj) -> bool:
        user = request.user
        if user.is_superuser or user.role in ("ADMIN", "RECEPTIONIST", "NURSE"):
            return True
        if user.role == "PATIENT":
            return getattr(obj, "patient_id", None) == user.id
        if user.role == "DOCTOR":
            doctor_user_id = getattr(getattr(obj, "doctor", None), "user_id", None)
            return doctor_user_id == user.id
        return False
