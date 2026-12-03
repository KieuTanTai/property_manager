from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("chat", "0002_integer_autofields")]

    operations = [
        migrations.AddField(
            model_name="conversationmodel",
            name="conversations_account_id",
            field=models.CharField(db_column="conversations_account_id", db_index=True, max_length=36, default=""),
            preserve_default=False,
        ),
    ]
