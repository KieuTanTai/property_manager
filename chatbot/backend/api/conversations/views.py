from __future__ import annotations

import logging
import os
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from backend.api.conversations.authentication import authenticated_account_id
from backend.apps.consultation.premise_rag_service import PremiseRagService
from backend.apps.services.chat.models import ConversationModel, MessageModel

# Singleton application instance
DEFAULT_LOGGER = logging.getLogger(__name__)
_premise_consultation = PremiseRagService()


class ConversationListView(APIView):
    def get(self, request):
        account_id, error = authenticated_account_id(request)
        if error:
            return error
        conversations = ConversationModel.objects.filter(conversations_account_id=account_id).order_by(
            "-conversations_created_at")
        data = [{"id": item.conversations_id, "title": item.conversations_title, "status": "ready"} for item in
                conversations]
        return Response(data, status=status.HTTP_200_OK)

    def post(self, request):
        account_id, error = authenticated_account_id(request)
        if error:
            return error
        title = str(request.data.get("title") or "Tư vấn mặt bằng").strip()[:255]
        conversation, created = ConversationModel.objects.get_or_create(
            conversations_account_id=account_id,
            defaults={"conversations_name": title, "conversations_title": title},
        )
        if created:
            MessageModel.objects.create(
                messages_conversation=conversation,
                messages_is_user_send=False,
                messages_content="Tôi là trợ lý tư vấn mặt bằng. Bạn muốn tìm hiểu điều gì?",
            )

        return Response({
            "conversation_id": conversation.conversations_id,
            "title": conversation.conversations_title,
            "status": "ready"
        }, status=status.HTTP_201_CREATED)


class ConversationDetailView(APIView):
    def get(self, request, conversation_id: int):
        account_id, error = authenticated_account_id(request)
        if error:
            return error
        try:
            conv = ConversationModel.objects.get(pk=conversation_id, conversations_account_id=account_id)
            return Response({
                "id": conv.conversations_id,
                "title": conv.conversations_title,
                "status": "ready"
            }, status=status.HTTP_200_OK)
        except (ValueError, ConversationModel.DoesNotExist):
            return Response({"error": "Conversation not found"}, status=status.HTTP_404_NOT_FOUND)


class ConversationStatusView(APIView):
    def get(self, request, conversation_id: int):
        account_id, error = authenticated_account_id(request)
        if error:
            return error
        if not ConversationModel.objects.filter(pk=conversation_id, conversations_account_id=account_id).exists():
            return Response({"error": "Conversation not found"}, status=status.HTTP_404_NOT_FOUND)
        return Response({
            "conversation_id": conversation_id,
            "status": "ready"
        }, status=status.HTTP_200_OK)


class MessageListView(APIView):
    def get(self, request, conversation_id: int):
        account_id, error = authenticated_account_id(request)
        if error:
            return error
        if not ConversationModel.objects.filter(pk=conversation_id, conversations_account_id=account_id).exists():
            return Response({"error": "Conversation not found"}, status=status.HTTP_404_NOT_FOUND)
        try:
            limit = max(1, min(int(request.query_params.get("limit", 50)), 100))
            offset = max(0, int(request.query_params.get("offset", 0)))
            conversation = ConversationModel.objects.get(pk=conversation_id, conversations_account_id=account_id)
            messages = MessageModel.objects.filter(messages_conversation=conversation).order_by("messages_created_at",
                                                                                                "messages_id")
            total = messages.count()
            data = [{"id": item.messages_id, "conversation_id": conversation_id,
                     "role": "user" if item.messages_is_user_send else "assistant",
                     "content": item.messages_content, "created_at": item.messages_created_at.isoformat()}
                    for item in messages[offset:offset + limit]]
            return Response({"conversation_id": conversation_id, "conversation_title": conversation.conversations_title,
                             "messages": data, "count": len(data), "total": total}, status=status.HTTP_200_OK)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response({"error": str(exc)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def post(self, request, conversation_id: int):
        account_id, error = authenticated_account_id(request)
        if error:
            return error
        content = request.data.get("user_input") or request.data.get("content")
        premises = request.data.get("premises")
        if not isinstance(premises, list):
            return Response(
                {"code": "PREMISE_SOURCE_REQUIRED", "error": "Thiếu dữ liệu mặt bằng để tư vấn."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            conversation = ConversationModel.objects.get(pk=conversation_id, conversations_account_id=account_id)
        except (ValueError, ConversationModel.DoesNotExist):
            return Response({"code": "CONVERSATION_NOT_FOUND", "error": "Không tìm thấy phiên tư vấn."},
                            status=status.HTTP_404_NOT_FOUND)

        if not isinstance(content, str) or not content.strip():
            return Response({"code": "INVALID_QUESTION", "error": "Vui lòng nhập câu hỏi cần tư vấn."},
                            status=status.HTTP_400_BAD_REQUEST)

        user_record = MessageModel.objects.create(
            messages_conversation=conversation,
            messages_is_user_send=True,
            messages_content=content.strip(),
        )
        try:
            prior_messages = None
            if not _premise_consultation.has_cached_conversation(conversation.conversations_id):
                prior_messages = [
                    {
                        "role": "user" if message.messages_is_user_send else "assistant",
                        "content": message.messages_content,
                    }
                    for message in MessageModel.objects.filter(
                        messages_conversation=conversation,
                    ).exclude(messages_id=user_record.messages_id).order_by("messages_created_at", "messages_id")
                ]
            assistant_message, retrieval_hits = _premise_consultation.answer(
                content.strip(),
                premises,
                conversation_id=conversation.conversations_id,
                prior_messages=prior_messages,
            )
        except Exception as exc:
            DEFAULT_LOGGER.exception(
                "Premise consultation failed (%s): %s.",
                type(exc).__name__,
                exc,
                extra={"source": "MessageListView"},
            )
            return Response(
                {"code": "CONSULTATION_UNAVAILABLE", "error": "Hiện chưa thể tạo câu trả lời. Vui lòng thử lại sau."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        assistant_record = MessageModel.objects.create(
            messages_conversation=conversation,
            messages_is_user_send=False,
            messages_content=assistant_message,
        )
        return Response({
            "conversation_id": conversation.conversations_id,
            "user_message_id": user_record.messages_id,
            "assistant_message_id": assistant_record.messages_id,
            "assistant_message": assistant_message,
            "assistant": assistant_message,
            "provider": "ollama",
            "model": os.getenv("OLLAMA_MODEL", "qwen2.5:3b"),
            "pipeline_type": "premise-rag",
            "retrieval_hits": retrieval_hits,
        }, status=status.HTTP_200_OK)
