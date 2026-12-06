from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from django.urls import path

from backend.api.urls import urlpatterns as api_urls

urlpatterns = [
    path("health", lambda request: JsonResponse({"status": "ok"}), name="health"),
] + api_urls

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
