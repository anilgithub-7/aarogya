from rest_framework.routers import DefaultRouter

from .views import DepartmentViewSet, HospitalViewSet, RoomViewSet

router = DefaultRouter()
router.register("departments", DepartmentViewSet, basename="department")
router.register("rooms", RoomViewSet, basename="room")
router.register("hospitals", HospitalViewSet, basename="hospital")

urlpatterns = router.urls
