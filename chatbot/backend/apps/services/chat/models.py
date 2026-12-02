from django.db import models


class ConversationModel(models.Model):
    conversations_id = models.AutoField(primary_key=True, auto_created=True, serialize=False, verbose_name="ID")
    conversations_account_id = models.CharField(max_length=36, unique=True, db_column="conversations_account_id")
    conversations_name = models.CharField(max_length=255, db_index=True, default="", db_column="conversations_name")
    conversations_title = models.CharField(max_length=255, default="", db_column="conversations_title")
    conversations_created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "conversations"


class MessageModel(models.Model):
    messages_id = models.AutoField(primary_key=True, auto_created=True, serialize=False, verbose_name="ID")
    messages_conversation = models.ForeignKey(
        ConversationModel, on_delete=models.CASCADE, related_name="messages", db_column="message_conversation_id"
    )
    messages_is_user_send = models.BooleanField()
    messages_content = models.TextField()
    messages_created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "messages"
