from django.urls import path, re_path

from .consumers import DepartmentQueueConsumer, DoctorQueueConsumer, UserConsumer

websocket_urlpatterns = [
    path("ws/me/", UserConsumer.as_asgi()),
    re_path(r"^ws/queue/doctor/(?P<doctor_id>\d+)/$", DoctorQueueConsumer.as_asgi()),
    re_path(r"^ws/queue/(?P<department_code>[A-Za-z0-9]+)/$", DepartmentQueueConsumer.as_asgi()),
]
