using AI.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AI.Infrastructure.Persistence.Configurations
{
    public sealed class MessageConfiguration : IEntityTypeConfiguration<MessageModel>
    {
        public void Configure(EntityTypeBuilder<MessageModel> message)
        {
            message.ToTable("messages");
            message.HasKey(item => item.MessagesId);
            message.Property(item => item.MessagesId)
                .HasColumnName("messages_id")
                .ValueGeneratedOnAdd();
            message.Property(item => item.MessagesConversationId)
                .HasColumnName("message_conversation_id")
                .IsRequired();
            message.Property(item => item.MessagesIsUserSend)
                .HasColumnName("messages_is_user_send")
                .IsRequired();
            message.Property(item => item.MessagesContent)
                .HasColumnName("messages_content")
                .HasColumnType("longtext")
                .IsRequired();
            message.Property(item => item.MessagesCreatedAt)
                .HasColumnName("messages_created_at")
                .HasColumnType("datetime(6)")
                .IsRequired();
            message.HasIndex(item => new { item.MessagesConversationId, item.MessagesCreatedAt, item.MessagesId });
        }
    }
}
