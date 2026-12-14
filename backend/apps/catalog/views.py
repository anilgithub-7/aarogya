from django.db.models import Count, Prefetch, Q
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import viewsets
from rest_framework.permissions import AllowAny

from apps.core.permissions import IsAdminOrReadOnly

from .models import Department, Hospital, Room
from .serializers import DepartmentSerializer, HospitalSerializer, RoomSerializer


@extend_schema_view(
    list=extend_schema(tags=["catalog"], description="Departments, open to anonymous callers so the public booking page and display board work without a login."),
    retrieve=extend_schema(tags=["catalog"]),
)
class DepartmentViewSet(viewsets.ModelViewSet):
    serializer_class = DepartmentSerializer
    filterset_fields = ["is_active", "accepts_walk_ins", "is_emergency", "hospital"]
    search_fields = ["name", "code", "description"]
    ordering_fields = ["display_order", "name", "created_at"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsAdminOrReadOnly()]

    def get_queryset(self):
        qs = (
            Department.objects.select_related("hospital")
            .prefetch_related(Prefetch("rooms", queryset=Room.objects.filter(is_active=True)))
            .annotate(
                active_doctor_count=Count(
                    "doctors", filter=Q(doctors__user__is_active=True), distinct=True
                )
            )
            # Spelled out because an annotation puts a GROUP BY on the query, and
            # Django then reports it as unordered however the model's Meta reads —
            # which leaves the paginator free to return the same department twice
            # across two pages.
            .order_by("display_order", "name")
        )
        # Anonymous and patient callers only ever see live departments.
        user = self.request.user
        if not (user.is_authenticated and user.is_clinical_staff):
            qs = qs.filter(is_active=True)
        return qs


@extend_schema_view(list=extend_schema(tags=["catalog"]), retrieve=extend_schema(tags=["catalog"]))
class RoomViewSet(viewsets.ModelViewSet):
    serializer_class = RoomSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["department", "kind", "is_active"]
    search_fields = ["name"]

    def get_queryset(self):
        return Room.objects.select_related("department")


@extend_schema_view(list=extend_schema(tags=["catalog"]), retrieve=extend_schema(tags=["catalog"]))
class HospitalViewSet(viewsets.ModelViewSet):
    serializer_class = HospitalSerializer
    filterset_fields = ["is_active"]
    search_fields = ["name", "city"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsAdminOrReadOnly()]

    def get_queryset(self):
        return Hospital.objects.prefetch_related("departments")
