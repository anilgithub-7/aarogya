"""Serializers for people and authentication."""

from __future__ import annotations

from django.contrib.auth import authenticate, password_validation
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from apps.catalog.serializers import DepartmentSummarySerializer

from .models import DoctorProfile, Gender, PatientProfile, Role, StaffProfile, User


# --------------------------------------------------------------------- users
class UserMiniSerializer(serializers.ModelSerializer):
    """Nested wherever a person is referenced. Kept tiny on purpose: this shape is
    embedded in every appointment and queue entry the API returns."""

    initials = serializers.CharField(read_only=True)
    display_name = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = ["id", "full_name", "display_name", "email", "phone", "role", "initials", "avatar"]


class UserSerializer(serializers.ModelSerializer):
    initials = serializers.CharField(read_only=True)
    role_display = serializers.CharField(source="get_role_display", read_only=True)

    class Meta:
        model = User
        fields = [
            "id", "public_id", "email", "full_name", "phone", "role", "role_display",
            "avatar", "initials", "is_active", "date_joined", "last_seen_at",
            "must_change_password",
        ]
        read_only_fields = ["id", "public_id", "date_joined", "last_seen_at", "initials"]


# --------------------------------------------------------------------- profiles
class PatientProfileSerializer(serializers.ModelSerializer):
    age = serializers.IntegerField(read_only=True)

    class Meta:
        model = PatientProfile
        fields = [
            "id", "mrn", "date_of_birth", "age", "gender", "blood_group",
            "address", "city", "emergency_contact_name", "emergency_contact_phone",
            "allergies", "chronic_conditions", "notes", "created_at",
        ]
        read_only_fields = ["id", "mrn", "age", "created_at"]


class PatientSerializer(serializers.ModelSerializer):
    """A patient as staff sees them: the account and the chart in one object."""

    user = UserMiniSerializer(read_only=True)
    age = serializers.IntegerField(read_only=True)

    class Meta:
        model = PatientProfile
        fields = [
            "id", "user", "mrn", "date_of_birth", "age", "gender", "blood_group",
            "address", "city", "emergency_contact_name", "emergency_contact_phone",
            "allergies", "chronic_conditions", "notes", "created_at",
        ]
        read_only_fields = fields


class PatientWriteSerializer(serializers.ModelSerializer):
    """
    Front-desk registration of a walk-in patient who has no account yet.
    Creates the `User` and the `PatientProfile` in one transaction; the password is
    left unusable until the patient claims the account.
    """

    email = serializers.EmailField(write_only=True)
    full_name = serializers.CharField(write_only=True, max_length=150)
    phone = serializers.CharField(write_only=True, max_length=20, required=False, allow_blank=True)

    class Meta:
        model = PatientProfile
        fields = [
            "email", "full_name", "phone",
            "date_of_birth", "gender", "blood_group", "address", "city",
            "emergency_contact_name", "emergency_contact_phone",
            "allergies", "chronic_conditions", "notes",
        ]

    def validate_email(self, value: str) -> str:
        value = value.lower().strip()
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    @transaction.atomic
    def create(self, validated_data):
        user = User.objects.create_user(
            email=validated_data.pop("email"),
            password=None,
            full_name=validated_data.pop("full_name"),
            phone=validated_data.pop("phone", ""),
            role=Role.PATIENT,
        )
        return PatientProfile.objects.create(user=user, **validated_data)


class DoctorSerializer(serializers.ModelSerializer):
    user = UserMiniSerializer(read_only=True)
    department = DepartmentSummarySerializer(read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True, default=None)
    display_name = serializers.CharField(read_only=True)

    class Meta:
        model = DoctorProfile
        fields = [
            "id", "user", "display_name", "department", "room", "room_name",
            "specialization", "qualifications", "license_number", "years_of_experience",
            "bio", "languages", "consultation_fee", "slot_duration_minutes",
            "avg_consultation_minutes", "is_accepting_appointments", "accepts_walk_ins",
            "rating", "rating_count", "created_at",
        ]
        read_only_fields = ["id", "rating", "rating_count", "created_at", "display_name"]


class DoctorPublicSerializer(serializers.ModelSerializer):
    """What an anonymous visitor browsing the doctor directory may see.
    Licence numbers and internal pacing fields are deliberately absent."""

    user = UserMiniSerializer(read_only=True)
    department = DepartmentSummarySerializer(read_only=True)
    display_name = serializers.CharField(read_only=True)

    class Meta:
        model = DoctorProfile
        fields = [
            "id", "user", "display_name", "department", "specialization",
            "qualifications", "years_of_experience", "bio", "languages",
            "consultation_fee", "slot_duration_minutes",
            "is_accepting_appointments", "accepts_walk_ins", "rating", "rating_count",
        ]


class DoctorWriteSerializer(serializers.ModelSerializer):
    """Admin creates the account and the clinical profile together."""

    email = serializers.EmailField(write_only=True)
    full_name = serializers.CharField(write_only=True, max_length=150)
    phone = serializers.CharField(write_only=True, max_length=20, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = DoctorProfile
        fields = [
            "email", "full_name", "phone", "password",
            "department", "room", "specialization", "qualifications", "license_number",
            "years_of_experience", "bio", "languages", "consultation_fee",
            "slot_duration_minutes", "avg_consultation_minutes",
            "is_accepting_appointments", "accepts_walk_ins",
        ]

    def validate_email(self, value: str) -> str:
        value = value.lower().strip()
        qs = User.objects.filter(email=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.user_id)
        if qs.exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def validate(self, attrs):
        room = attrs.get("room")
        department = attrs.get("department") or getattr(self.instance, "department", None)
        if room and department and room.department_id != department.id:
            raise serializers.ValidationError(
                {"room": "That room belongs to a different department."}
            )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        from apps.core.utils import random_password

        password = validated_data.pop("password", None) or random_password()
        user = User.objects.create_user(
            email=validated_data.pop("email"),
            password=password,
            full_name=validated_data.pop("full_name"),
            phone=validated_data.pop("phone", ""),
            role=Role.DOCTOR,
        )
        user.must_change_password = True
        user.save(update_fields=["must_change_password"])
        profile = DoctorProfile.objects.create(user=user, **validated_data)
        # Surface the generated password once, so the admin can hand it over.
        profile._generated_password = password
        return profile

    @transaction.atomic
    def update(self, instance, validated_data):
        user_fields = {
            "email": validated_data.pop("email", None),
            "full_name": validated_data.pop("full_name", None),
            "phone": validated_data.pop("phone", None),
        }
        password = validated_data.pop("password", None)
        changed = [k for k, v in user_fields.items() if v is not None]
        for key in changed:
            setattr(instance.user, key, user_fields[key])
        if password:
            instance.user.set_password(password)
            changed.append("password")
        if changed:
            instance.user.save(update_fields=changed)
        return super().update(instance, validated_data)

    def to_representation(self, instance):
        data = DoctorSerializer(instance, context=self.context).data
        if getattr(instance, "_generated_password", None):
            data["generated_password"] = instance._generated_password
        return data


class StaffSerializer(serializers.ModelSerializer):
    user = UserMiniSerializer(read_only=True)
    department = DepartmentSummarySerializer(read_only=True)

    class Meta:
        model = StaffProfile
        fields = [
            "id", "user", "department", "designation", "employee_id",
            "can_manage_queue", "created_at",
        ]
        read_only_fields = fields


class StaffWriteSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(write_only=True)
    full_name = serializers.CharField(write_only=True, max_length=150)
    phone = serializers.CharField(write_only=True, max_length=20, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    role = serializers.ChoiceField(
        choices=[(Role.RECEPTIONIST, "Receptionist"), (Role.NURSE, "Nurse"), (Role.ADMIN, "Administrator")],
        write_only=True,
        default=Role.RECEPTIONIST,
    )

    class Meta:
        model = StaffProfile
        fields = [
            "email", "full_name", "phone", "password", "role",
            "department", "designation", "employee_id", "can_manage_queue",
        ]

    def validate_email(self, value: str) -> str:
        value = value.lower().strip()
        qs = User.objects.filter(email=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.user_id)
        if qs.exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    @transaction.atomic
    def create(self, validated_data):
        from apps.core.utils import random_password

        role = validated_data.pop("role", Role.RECEPTIONIST)
        password = validated_data.pop("password", None) or random_password()
        user = User.objects.create_user(
            email=validated_data.pop("email"),
            password=password,
            full_name=validated_data.pop("full_name"),
            phone=validated_data.pop("phone", ""),
            role=role,
        )
        if role == Role.ADMIN:
            user.is_staff = True
        user.must_change_password = True
        user.save(update_fields=["is_staff", "must_change_password"])
        profile = StaffProfile.objects.create(user=user, **validated_data)
        profile._generated_password = password
        return profile

    def to_representation(self, instance):
        data = StaffSerializer(instance, context=self.context).data
        if getattr(instance, "_generated_password", None):
            data["generated_password"] = instance._generated_password
        return data


# --------------------------------------------------------------------- me
class MeSerializer(serializers.ModelSerializer):
    """Everything the frontend needs after sign-in, in one request."""

    initials = serializers.CharField(read_only=True)
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    patient_profile = PatientProfileSerializer(read_only=True)
    doctor_profile = DoctorSerializer(read_only=True)
    staff_profile = StaffSerializer(read_only=True)
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "public_id", "email", "full_name", "phone", "role", "role_display",
            "avatar", "initials", "is_active", "is_superuser", "must_change_password",
            "date_joined", "last_seen_at",
            "patient_profile", "doctor_profile", "staff_profile", "permissions",
        ]
        read_only_fields = fields

    def get_permissions(self, obj: User) -> dict:
        """Capability flags, so the UI hides what the API would refuse anyway."""
        return {
            "manage_catalog": obj.is_admin,
            "manage_staff": obj.is_admin,
            "manage_schedules": obj.is_admin or obj.is_doctor,
            "manage_queue": obj.is_admin or obj.is_front_desk,
            "serve_queue": obj.is_admin or obj.is_doctor,
            "book_for_others": obj.is_admin or obj.is_front_desk,
            "view_analytics": obj.is_admin,
        }


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """Self-service edits. Role and activation are intentionally not writable here."""

    class Meta:
        model = User
        fields = ["full_name", "phone", "avatar"]


# --------------------------------------------------------------------- auth
class RegisterSerializer(serializers.Serializer):
    """Public patient self-registration. Only ever creates a PATIENT."""

    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, style={"input_type": "password"})
    password_confirm = serializers.CharField(write_only=True, style={"input_type": "password"})

    date_of_birth = serializers.DateField(required=False, allow_null=True)
    gender = serializers.ChoiceField(choices=Gender.choices, required=False, allow_blank=True)
    blood_group = serializers.CharField(max_length=5, required=False, allow_blank=True)

    def validate_email(self, value: str) -> str:
        value = value.lower().strip()
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs.pop("password_confirm"):
            raise serializers.ValidationError({"password_confirm": "The two passwords do not match."})
        password_validation.validate_password(attrs["password"])
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        profile_fields = {
            key: validated_data.pop(key)
            for key in ("date_of_birth", "gender", "blood_group")
            if key in validated_data
        }
        user = User.objects.create_user(
            email=validated_data["email"],
            password=validated_data["password"],
            full_name=validated_data["full_name"],
            phone=validated_data.get("phone", ""),
            role=Role.PATIENT,
        )
        PatientProfile.objects.create(user=user, **{k: v for k, v in profile_fields.items() if v not in (None, "")})
        return user


class TokenObtainSerializer(TokenObtainPairSerializer):
    """
    Email + password sign-in that returns the user alongside the tokens.

    Without this the frontend must make a second call to /auth/me just to learn
    which dashboard to route to, which shows a blank screen on every login.
    """

    username_field = "email"

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = user.role
        token["name"] = user.full_name
        return token

    def validate(self, attrs):
        credentials = {
            "email": attrs.get("email", "").lower().strip(),
            "password": attrs.get("password"),
        }
        user = authenticate(request=self.context.get("request"), **credentials)
        if user is None:
            # Django's ModelBackend already refuses inactive users, so a deactivated
            # account would otherwise be indistinguishable from a wrong password and
            # the person would reset their password in a loop forever. Check the
            # record directly, but only after the password verifies — announcing
            # "deactivated" on a bad password would hand out account existence.
            existing = User.objects.filter(email=credentials["email"]).first()
            if existing and not existing.is_active and existing.check_password(
                credentials["password"] or ""
            ):
                raise serializers.ValidationError(
                    {"detail": "This account has been deactivated. Contact the administrator."},
                    code="inactive_account",
                )
            # Same message for "no such account" and "wrong password": telling them
            # apart lets anyone enumerate who has an account here.
            raise serializers.ValidationError(
                {"detail": "Incorrect email or password."}, code="authentication_failed"
            )

        refresh = self.get_token(user)
        user.touch()
        return {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": MeSerializer(user, context=self.context).data,
        }


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)
    new_password_confirm = serializers.CharField(write_only=True)

    def validate_current_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Your current password is incorrect.")
        return value

    def validate(self, attrs):
        if attrs["new_password"] != attrs.pop("new_password_confirm"):
            raise serializers.ValidationError({"new_password_confirm": "The two passwords do not match."})
        password_validation.validate_password(attrs["new_password"], self.context["request"].user)
        return attrs

    def save(self, **kwargs):
        user = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])
        return user
