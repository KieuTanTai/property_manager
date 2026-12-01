from django.urls import include, path

urlpatterns = [path("api/conversations/", include("backend.api.conversations.urls"))]
