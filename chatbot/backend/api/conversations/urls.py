from django.urls import path

from backend.api.conversations.views import (
    ConversationListView,
    ConversationDetailView,
    ConversationStatusView,
    MessageListView,
)

urlpatterns = [
    path("", ConversationListView.as_view(), name="conversations"),
    path("<int:conversation_id>/", ConversationDetailView.as_view(), name="conversation-detail"),
    path("<int:conversation_id>/status/", ConversationStatusView.as_view(), name="conversation-status"),
    path("<int:conversation_id>/messages/", MessageListView.as_view(), name="messages"),
]
