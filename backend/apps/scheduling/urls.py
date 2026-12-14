from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    AvailabilityCalendarView,
    AvailabilityView,
    DoctorScheduleViewSet,
    NextAvailableView,
    TimeOffViewSet,
    WorkingWeekView,
)

router = DefaultRouter()
router.register("schedules", DoctorScheduleViewSet, basename="schedule")
router.register("time-off", TimeOffViewSet, basename="time-off")

urlpatterns = [
    path("availability/", AvailabilityView.as_view(), name="availability"),
    path("availability/calendar/", AvailabilityCalendarView.as_view(), name="availability-calendar"),
    path("availability/next/", NextAvailableView.as_view(), name="availability-next"),
    path("working-week/", WorkingWeekView.as_view(), name="working-week"),
    path("", include(router.urls)),
]
