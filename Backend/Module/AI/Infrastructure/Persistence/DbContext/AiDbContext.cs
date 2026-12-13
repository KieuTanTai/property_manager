using AI.Infrastructure.Persistence.Configurations;
using AI.Models;
using Microsoft.EntityFrameworkCore;

namespace AI.Infrastructure.Persistence.DbContext
{
    public sealed class AiDbContext(DbContextOptions<AiDbContext> options) : Microsoft.EntityFrameworkCore.DbContext(options)
    {
        public DbSet<ConversationModel> Conversations
        {
            get => Set<ConversationModel>();
        }

        public DbSet<MessageModel> Messages
        {
            get => Set<MessageModel>();
        }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            modelBuilder.ApplyConfiguration(new ConversationConfiguration());
            modelBuilder.ApplyConfiguration(new MessageConfiguration());
        }
    }
}
