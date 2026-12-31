from django.urls import include, path

from backend.api.internal.views import PremiseCacheInvalidationView

urlpatterns = [
    path("api/health/", include("backend.api.health.urls")),
    path("api/internal/premises/cache/invalidate/", PremiseCacheInvalidationView.as_view()),
    path("api/conversations/", include("backend.api.conversations.urls")),
]
