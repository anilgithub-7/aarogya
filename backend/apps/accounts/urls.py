from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    ChangePasswordView,
    DoctorViewSet,
    LoginView,
    LogoutView,
    MeView,
    PatientViewSet,
    RefreshView,
    RegisterView,
    StaffViewSet,
    UserViewSet,
)

router = DefaultRouter()
router.register("doctors", DoctorViewSet, basename="doctor")
router.register("patients", PatientViewSet, basename="patient")
router.register("staff", StaffViewSet, basename="staff")
router.register("users", UserViewSet, basename="user")

auth_urlpatterns = [
    path("login/", LoginView.as_view(), name="login"),
    path("refresh/", RefreshView.as_view(), name="token-refresh"),
    path("register/", RegisterView.as_view(), name="register"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("me/", MeView.as_view(), name="me"),
    path("change-password/", ChangePasswordView.as_view(), name="change-password"),
]

urlpatterns = [path("", include(router.urls))]
