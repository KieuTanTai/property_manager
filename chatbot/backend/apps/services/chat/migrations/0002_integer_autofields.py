import django.db.models.deletion
import json
import uuid
from django.db import migrations, models
from pathlib import Path

TABLES = {
    "conversations": ("conversations_id", "conversations_created_at"),
    "documents": ("document_id", "documents_created_at"),
    "conversation_cache": ("conversation_cache_id", "conversation_cache_created_at"),
    "conversation_files": ("conversation_files_id", "conversation_files_uploaded_at"),
    "messages": ("messages_id", "messages_created_at"),
}


def convert_existing_ids_to_integers(apps, schema_editor):
    """Re-key existing UUID rows and their foreign keys before changing column types."""
    connection = schema_editor.connection
    constraints_disabled = connection.disable_constraint_checking()
    if not constraints_disabled:
        raise RuntimeError("Could not disable foreign-key checks while converting chat IDs.")
    quote = connection.ops.quote_name

    try:
        with connection.cursor() as cursor:
            mappings = {}
            for table, (primary_key, sort_column) in TABLES.items():
                cursor.execute(
                    f"SELECT {quote(primary_key)} FROM {quote(table)} "
                    f"ORDER BY {quote(sort_column)}, {quote(primary_key)}"
                )
                old_ids = [row[0] for row in cursor.fetchall()]
                mappings[table] = {old_id: index for index, old_id in enumerate(old_ids, start=1)}

            foreign_keys = (
                ("documents", "documents_conversation_id", "conversations"),
                ("conversation_cache", "conversation_cache_conversation_id", "conversations"),
                ("conversation_files", "conversation_files_document_id", "documents"),
                ("messages", "message_conversation_id", "conversations"),
            )

            for table, (primary_key, _) in TABLES.items():
                id_map = mappings[table]
                cursor.executemany(
                    f"UPDATE {quote(table)} SET {quote(primary_key)} = %s "
                    f"WHERE {quote(primary_key)} = %s",
                    [(new_id, old_id) for old_id, new_id in id_map.items()],
                )

            for table, foreign_key, referenced_table in foreign_keys:
                id_map = mappings[referenced_table]
                cursor.executemany(
                    f"UPDATE {quote(table)} SET {quote(foreign_key)} = %s "
                    f"WHERE {quote(foreign_key)} = %s",
                    [(new_id, old_id) for old_id, new_id in id_map.items()],
                )

            metadata_dir = Path(__file__).resolve().parents[4] / "metadata"
            for old_id, new_id in mappings["conversations"].items():
                old_file_names = {str(old_id)}
                try:
                    old_file_names.add(str(uuid.UUID(str(old_id))))
                except (ValueError, AttributeError):
                    pass
                for directory, extension in (("faiss", "faiss"), ("bm25", "bm25"), ("cache", "json")):
                    source_dir = metadata_dir / directory
                    if not source_dir.exists():
                        continue
                    for old_file_name in old_file_names:
                        for source in source_dir.rglob(f"{old_file_name}.{extension}"):
                            destination = source.with_name(f"{new_id}.{extension}")
                            if source == destination or destination.exists():
                                continue
                            source.rename(destination)
                            if extension == "json":
                                try:
                                    cache_data = json.loads(destination.read_text(encoding="utf-8"))
                                    if isinstance(cache_data, dict):
                                        cache_data["key"] = str(new_id)
                                        destination.write_text(json.dumps(cache_data), encoding="utf-8")
                                except (OSError, json.JSONDecodeError):
                                    pass
    except Exception:
        connection.enable_constraint_checking()
        raise


def enable_foreign_key_checks(apps, schema_editor):
    connection = schema_editor.connection
    connection.enable_constraint_checking()
    connection.check_constraints()


class Migration(migrations.Migration):
    # SQLite requires foreign-key checks to be disabled outside a transaction while
    # old UUID keys and their references are converted together.
    atomic = False

    dependencies = [("chat", "0001_initial")]

    operations = [
        migrations.RunPython(convert_existing_ids_to_integers),
        migrations.AlterField(
            model_name="conversationmodel",
            name="conversations_id",
            field=models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID"),
        ),
        migrations.AlterField(
            model_name="documentmodel",
            name="document_id",
            field=models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID"),
        ),
        migrations.AlterField(
            model_name="conversationcachemodel",
            name="conversation_cache_id",
            field=models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID"),
        ),
        migrations.AlterField(
            model_name="conversationfilesmodel",
            name="conversation_files_id",
            field=models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID"),
        ),
        migrations.AlterField(
            model_name="messagemodel",
            name="messages_id",
            field=models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID"),
        ),
        migrations.AlterField(
            model_name="documentmodel",
            name="documents_conversation",
            field=models.OneToOneField(db_column="documents_conversation_id",
                                       on_delete=django.db.models.deletion.CASCADE, related_name="document",
                                       to="chat.conversationmodel"),
        ),
        migrations.AlterField(
            model_name="conversationcachemodel",
            name="conversation_cache_conversation",
            field=models.OneToOneField(db_column="conversation_cache_conversation_id",
                                       on_delete=django.db.models.deletion.CASCADE, related_name="conversation_cache",
                                       to="chat.conversationmodel"),
        ),
        migrations.AlterField(
            model_name="conversationfilesmodel",
            name="conversation_files_document",
            field=models.ForeignKey(db_column="conversation_files_document_id",
                                    on_delete=django.db.models.deletion.CASCADE, related_name="conversation_files",
                                    to="chat.documentmodel"),
        ),
        migrations.AlterField(
            model_name="messagemodel",
            name="messages_conversation",
            field=models.ForeignKey(db_column="message_conversation_id", on_delete=django.db.models.deletion.CASCADE,
                                    related_name="messages", to="chat.conversationmodel"),
        ),
        migrations.RunPython(enable_foreign_key_checks),
    ]
