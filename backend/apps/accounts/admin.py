from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.contrib.auth.forms import AdminPasswordChangeForm
from django.utils.translation import gettext_lazy as _

from .models import DoctorProfile, PatientProfile, StaffProfile, User


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    change_password_form = AdminPasswordChangeForm
    ordering = ["email"]
    list_display = ("email", "full_name", "role", "phone", "is_active", "is_staff", "last_seen_at")
    list_filter = ("role", "is_active", "is_staff", "is_superuser")
    search_fields = ("email", "full_name", "phone")
    readonly_fields = ("date_joined", "last_login", "last_seen_at", "public_id")

    fieldsets = (
        (None, {"fields": ("email", "password")}),
        (_("Personal"), {"fields": ("full_name", "phone", "avatar")}),
        (_("Role & access"), {"fields": ("role", "is_active", "is_staff", "is_superuser",
                                         "must_change_password", "groups", "user_permissions")}),
        (_("Timestamps"), {"fields": ("date_joined", "last_login", "last_seen_at", "public_id")}),
    )
    add_fieldsets = (
        (None, {
            "classes": ("wide",),
            "fields": ("email", "full_name", "role", "password1", "password2"),
        }),
    )


@admin.register(DoctorProfile)
class DoctorProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "department", "specialization", "consultation_fee",
                    "slot_duration_minutes", "is_accepting_appointments")
    list_filter = ("department", "is_accepting_appointments", "accepts_walk_ins")
    search_fields = ("user__full_name", "user__email", "specialization", "license_number")
    autocomplete_fields = ("user",)


@admin.register(PatientProfile)
class PatientProfileAdmin(admin.ModelAdmin):
    list_display = ("mrn", "user", "gender", "blood_group", "city", "created_at")
    list_filter = ("gender", "blood_group")
    search_fields = ("mrn", "user__full_name", "user__email", "user__phone")
    readonly_fields = ("mrn",)
    autocomplete_fields = ("user",)


@admin.register(StaffProfile)
class StaffProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "designation", "department", "employee_id", "can_manage_queue")
    list_filter = ("department", "can_manage_queue")
    search_fields = ("user__full_name", "user__email", "employee_id")
    autocomplete_fields = ("user",)
