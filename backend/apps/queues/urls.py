from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import QueueBoardView, QueueEntryViewSet, QueueOverviewView

router = DefaultRouter()
router.register("entries", QueueEntryViewSet, basename="queue-entry")

urlpatterns = [
    path("board/", QueueBoardView.as_view(), name="queue-board"),
    path("overview/", QueueOverviewView.as_view(), name="queue-overview"),
    path("", include(router.urls)),
]
