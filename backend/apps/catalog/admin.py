from django.contrib import admin

from .models import Department, Hospital, Room


class RoomInline(admin.TabularInline):
    model = Room
    extra = 0
    fields = ("name", "kind", "floor", "is_active")


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "floor", "is_active", "accepts_walk_ins", "is_emergency", "display_order")
    list_filter = ("is_active", "accepts_walk_ins", "is_emergency", "hospital")
    search_fields = ("name", "code")
    prepopulated_fields = {}
    inlines = [RoomInline]


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ("name", "department", "kind", "floor", "is_active")
    list_filter = ("kind", "is_active", "department")
    search_fields = ("name",)


@admin.register(Hospital)
class HospitalAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "city", "phone", "is_active")
    search_fields = ("name", "code", "city")
