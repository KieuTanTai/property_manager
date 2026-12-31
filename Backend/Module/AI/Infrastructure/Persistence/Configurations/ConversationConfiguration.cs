using AI.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AI.Infrastructure.Persistence.Configurations
{
    public sealed class ConversationConfiguration : IEntityTypeConfiguration<ConversationModel>
    {
        public void Configure(EntityTypeBuilder<ConversationModel> conversation)
        {
            conversation.ToTable("conversations");
            conversation.HasKey(item => item.ConversationsId);
            conversation.Property(item => item.ConversationsId)
                .HasColumnName("conversations_id")
                .ValueGeneratedOnAdd();
            conversation.Property(item => item.ConversationsAccountId)
                .HasColumnName("conversations_account_id")
                .IsRequired();
            conversation.HasIndex(item => item.ConversationsAccountId).IsUnique();
            conversation.Property(item => item.ConversationsName)
                .HasColumnName("conversations_name")
                .HasMaxLength(255)
                .HasDefaultValue("")
                .IsRequired();
            conversation.HasIndex(item => item.ConversationsName);
            conversation.Property(item => item.ConversationsTitle)
                .HasColumnName("conversations_title")
                .HasMaxLength(255)
                .HasDefaultValue("")
                .IsRequired();
            conversation.Property(item => item.ConversationsCreatedAt)
                .HasColumnName("conversations_created_at")
                .HasColumnType("datetime(6)")
                .IsRequired();
            conversation.HasMany<MessageModel>()
                .WithOne()
                .HasForeignKey(item => item.MessagesConversationId)
                .OnDelete(DeleteBehavior.Cascade);
        }
    }
}
