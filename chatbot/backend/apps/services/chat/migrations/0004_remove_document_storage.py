from django.db import migrations, models


def remove_unowned_legacy_conversations(apps, schema_editor):
    Conversation = apps.get_model("chat", "ConversationModel")
    Conversation.objects.filter(conversations_account_id="").delete()


class Migration(migrations.Migration):
    dependencies = [("chat", "0003_conversation_account_id")]

    operations = [
        migrations.RunPython(remove_unowned_legacy_conversations, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="conversationmodel",
            name="conversations_account_id",
            field=models.CharField(db_column="conversations_account_id", max_length=36, unique=True),
        ),
        migrations.DeleteModel(name="ConversationFilesModel"),
        migrations.DeleteModel(name="DocumentModel"),
        migrations.DeleteModel(name="ConversationCacheModel"),
    ]
