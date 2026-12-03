from django.urls import include, path

urlpatterns = [
    path("api/health/", include("backend.api.health.urls")),
    path("api/conversations/", include("backend.api.conversations.urls")),
]
