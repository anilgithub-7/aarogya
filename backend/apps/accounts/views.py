"""Authentication endpoints and people directories."""

from __future__ import annotations

from contextlib import suppress

from drf_spectacular.utils import OpenApiResponse, extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from apps.core.audit import record
from apps.core.models import AuditLog
from apps.core.permissions import IsAdmin, IsClinicalStaff, IsFrontDesk

from .models import DoctorProfile, PatientProfile, StaffProfile, User
from .serializers import (
    ChangePasswordSerializer,
    DoctorPublicSerializer,
    DoctorSerializer,
    DoctorWriteSerializer,
    MeSerializer,
    PatientSerializer,
    PatientWriteSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    StaffSerializer,
    StaffWriteSerializer,
    TokenObtainSerializer,
)


# --------------------------------------------------------------------- auth
@extend_schema(
    tags=["auth"],
    summary="Sign in",
    description="Email + password. Returns an access token, a refresh token and the "
    "full current-user object so the client can route to the right dashboard immediately.",
)
class LoginView(TokenObtainPairView):
    serializer_class = TokenObtainSerializer
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        if response.status_code == 200:
            user_id = (response.data.get("user") or {}).get("id")
            if user_id:
                record(
                    verb=AuditLog.Verb.LOGIN,
                    actor=User.objects.filter(pk=user_id).first(),
                    description="Signed in",
                    request=request,
                )
        return response


@extend_schema(tags=["auth"], summary="Refresh the access token")
class RefreshView(TokenRefreshView):
    permission_classes = [AllowAny]
    throttle_scope = "auth"


@extend_schema(
    tags=["auth"],
    summary="Register as a patient",
    description="Public self-registration. Always creates a PATIENT account with a "
    "patient chart attached; staff accounts are created by an administrator.",
    responses={201: MeSerializer},
)
class RegisterView(GenericAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        refresh = RefreshToken.for_user(user)
        refresh["role"] = user.role
        refresh["name"] = user.full_name

        record(verb=AuditLog.Verb.CREATE, target=user, actor=user,
               description="Patient self-registered", request=request)

        from apps.notifications.services import notify_welcome

        notify_welcome(user)

        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": MeSerializer(user, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


@extend_schema(
    tags=["auth"],
    summary="Sign out",
    description="Blacklists the supplied refresh token so it cannot be exchanged again.",
    request={"application/json": {"type": "object", "properties": {"refresh": {"type": "string"}}}},
    responses={205: OpenApiResponse(description="Token blacklisted")},
)
class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        token = request.data.get("refresh")
        if token:
            # Already expired or already blacklisted: the caller's intent is
            # satisfied either way, so this is not an error worth surfacing.
            with suppress(TokenError):
                RefreshToken(token).blacklist()
        record(verb=AuditLog.Verb.LOGOUT, actor=request.user, description="Signed out", request=request)
        return Response(status=status.HTTP_205_RESET_CONTENT)


@extend_schema_view(
    get=extend_schema(tags=["auth"], summary="Current user", responses={200: MeSerializer}),
    patch=extend_schema(tags=["auth"], summary="Update my own profile", responses={200: MeSerializer}),
)
class MeView(APIView):
    permission_classes = [IsAuthenticated]
    serializer_class = MeSerializer

    def get(self, request):
        request.user.touch()
        return Response(MeSerializer(request.user, context={"request": request}).data)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        record(verb=AuditLog.Verb.UPDATE, target=request.user, actor=request.user,
               description="Updated own profile", request=request)
        return Response(MeSerializer(request.user, context={"request": request}).data)


@extend_schema(tags=["auth"], summary="Change my password")
class ChangePasswordView(GenericAPIView):
    serializer_class = ChangePasswordSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "auth"

    def post(self, request):
        serializer = self.get_serializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        record(verb=AuditLog.Verb.ACTION, target=request.user, actor=request.user,
               description="Changed password", request=request)
        return Response({"detail": "Your password has been changed."})


# --------------------------------------------------------------------- directories
@extend_schema_view(
    list=extend_schema(tags=["people"], summary="List doctors"),
    retrieve=extend_schema(tags=["people"], summary="Doctor detail"),
    create=extend_schema(tags=["people"], summary="Create a doctor (admin)"),
)
class DoctorViewSet(viewsets.ModelViewSet):
    """
    Readable by anyone — the public booking flow needs the directory. Writable only
    by administrators, and the public serializer withholds licence numbers.
    """

    filterset_fields = ["department", "is_accepting_appointments", "accepts_walk_ins", "specialization"]
    search_fields = ["user__full_name", "specialization", "qualifications", "department__name"]
    ordering_fields = ["user__full_name", "years_of_experience", "rating", "consultation_fee"]

    def get_queryset(self):
        return (
            DoctorProfile.objects.select_related("user", "department", "room")
            .filter(user__is_active=True)
        )

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsAdmin()]

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return DoctorWriteSerializer
        user = self.request.user
        if user.is_authenticated and user.is_clinical_staff:
            return DoctorSerializer
        return DoctorPublicSerializer

    def perform_create(self, serializer):
        profile = serializer.save()
        record(verb=AuditLog.Verb.CREATE, target=profile, actor=self.request.user,
               description=f"Created doctor {profile.display_name}", request=self.request)

    def perform_update(self, serializer):
        profile = serializer.save()
        record(verb=AuditLog.Verb.UPDATE, target=profile, actor=self.request.user,
               description=f"Updated doctor {profile.display_name}", request=self.request)

    def perform_destroy(self, instance):
        instance.user.is_active = False
        instance.user.save(update_fields=["is_active"])
        instance.delete()  # soft
        record(verb=AuditLog.Verb.DELETE, target=instance, actor=self.request.user,
               description=f"Deactivated doctor {instance.display_name}", request=self.request)

    @extend_schema(tags=["people"], summary="My own doctor profile", responses={200: DoctorSerializer})
    @action(detail=False, methods=["get"], permission_classes=[IsAuthenticated], url_path="me")
    def me(self, request):
        profile = (
            DoctorProfile.objects.select_related("user", "department", "room")
            .filter(user=request.user)
            .first()
        )
        if not profile:
            return Response({"detail": "You do not have a doctor profile.", "code": "not_a_doctor"},
                            status=status.HTTP_404_NOT_FOUND)
        return Response(DoctorSerializer(profile, context={"request": request}).data)


@extend_schema_view(
    list=extend_schema(tags=["people"], summary="List patients (staff only)"),
    retrieve=extend_schema(tags=["people"], summary="Patient chart"),
    create=extend_schema(tags=["people"], summary="Register a walk-in patient"),
)
class PatientViewSet(viewsets.ModelViewSet):
    """
    Staff-only. A patient reads their own chart through `/auth/me`, never through
    this list — otherwise the search endpoint becomes a patient directory leak.
    """

    permission_classes = [IsClinicalStaff]
    filterset_fields = ["gender", "blood_group", "city"]
    search_fields = ["user__full_name", "user__email", "user__phone", "mrn"]
    ordering_fields = ["created_at", "user__full_name", "mrn"]

    def get_queryset(self):
        return PatientProfile.objects.select_related("user")

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return PatientWriteSerializer
        return PatientSerializer

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy"):
            return [IsFrontDesk()]
        return [IsClinicalStaff()]

    def perform_create(self, serializer):
        profile = serializer.save()
        record(verb=AuditLog.Verb.CREATE, target=profile, actor=self.request.user,
               description=f"Registered patient {profile.mrn}", request=self.request)

    def perform_update(self, serializer):
        profile = serializer.save()
        record(verb=AuditLog.Verb.UPDATE, target=profile, actor=self.request.user,
               description=f"Updated patient {profile.mrn}", request=self.request)


@extend_schema_view(
    list=extend_schema(tags=["people"], summary="List staff (admin)"),
    create=extend_schema(tags=["people"], summary="Create a staff account (admin)"),
)
class StaffViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdmin]
    filterset_fields = ["department", "can_manage_queue", "user__role"]
    search_fields = ["user__full_name", "user__email", "designation", "employee_id"]

    def get_queryset(self):
        return StaffProfile.objects.select_related("user", "department")

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return StaffWriteSerializer
        return StaffSerializer

    def perform_create(self, serializer):
        profile = serializer.save()
        record(verb=AuditLog.Verb.CREATE, target=profile, actor=self.request.user,
               description=f"Created staff account {profile.user.email}", request=self.request)

    def perform_destroy(self, instance):
        instance.user.is_active = False
        instance.user.save(update_fields=["is_active"])
        instance.delete()
        record(verb=AuditLog.Verb.DELETE, target=instance, actor=self.request.user,
               description=f"Deactivated staff {instance.user.email}", request=self.request)


@extend_schema_view(
    list=extend_schema(tags=["people"], summary="All user accounts (admin)"),
)
class UserViewSet(viewsets.ReadOnlyModelViewSet):
    """Flat account list for the admin user-management screen."""

    permission_classes = [IsAdmin]
    serializer_class = MeSerializer
    filterset_fields = ["role", "is_active"]
    search_fields = ["full_name", "email", "phone"]
    ordering_fields = ["full_name", "date_joined", "last_seen_at"]

    def get_queryset(self):
        return User.objects.select_related(
            "patient_profile", "doctor_profile__department", "staff_profile__department"
        ).all()

    @extend_schema(tags=["people"], summary="Activate or deactivate an account")
    @action(detail=True, methods=["post"], url_path="set-active")
    def set_active(self, request, pk=None):
        user = self.get_object()
        if user == request.user:
            return Response(
                {"detail": "You cannot deactivate your own account.", "code": "self_deactivation"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.is_active = bool(request.data.get("is_active", True))
        user.save(update_fields=["is_active"])
        record(verb=AuditLog.Verb.UPDATE, target=user, actor=request.user,
               description=f"{'Activated' if user.is_active else 'Deactivated'} {user.email}",
               request=request)
        return Response(MeSerializer(user, context={"request": request}).data)
