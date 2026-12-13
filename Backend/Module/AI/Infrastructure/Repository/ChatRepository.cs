using AI.Infrastructure.Persistence.DbContext;
using AI.Interfaces.IRepository;
using AI.Models;
using Microsoft.EntityFrameworkCore;

namespace AI.Infrastructure.Repository
{
    public sealed class ChatRepository(AiDbContext dbContext) : IChatRepository
    {
        private readonly AiDbContext _db = dbContext;

        public async Task<IReadOnlyList<ConversationModel>> GetByAccountIdAsync(string accountId,
            CancellationToken cancellationToken = default) =>
            await _db.Conversations.AsNoTracking()
                .Where(item => item.ConversationsAccountId == Guid.Parse(accountId))
                .OrderByDescending(item => item.ConversationsCreatedAt)
                .ToListAsync(cancellationToken);

        public Task<ConversationModel?> GetByIdAndAccountIdAsync(int conversationId, string accountId,
            CancellationToken cancellationToken = default) =>
            _db.Conversations.AsNoTracking().FirstOrDefaultAsync(
                item => item.ConversationsId == conversationId
                       && item.ConversationsAccountId == Guid.Parse(accountId),
                cancellationToken);

        public Task<ConversationModel?> GetByAccountIdTrackedAsync(string accountId,
            CancellationToken cancellationToken = default) =>
            _db.Conversations.FirstOrDefaultAsync(
                item => item.ConversationsAccountId == Guid.Parse(accountId), cancellationToken);

        public async Task AddConversationAsync(ConversationModel conversation,
            CancellationToken cancellationToken = default) =>
            await _db.Conversations.AddAsync(conversation, cancellationToken);

        public async Task AddMessageAsync(MessageModel message, CancellationToken cancellationToken = default) =>
            await _db.Messages.AddAsync(message, cancellationToken);

        public async Task AddMessagesAsync(IReadOnlyCollection<MessageModel> messages,
            CancellationToken cancellationToken = default) =>
            await _db.Messages.AddRangeAsync(messages, cancellationToken);

        public async Task<IReadOnlyList<MessageModel>> GetMessagesAsync(int conversationId, int offset, int limit,
            CancellationToken cancellationToken = default) =>
            await _db.Messages.AsNoTracking()
                .Where(item => item.MessagesConversationId == conversationId)
                .OrderBy(item => item.MessagesCreatedAt)
                .ThenBy(item => item.MessagesId)
                .Skip(offset)
                .Take(limit)
                .ToListAsync(cancellationToken);

        public async Task<IReadOnlyList<MessageModel>> GetRecentMessagesAsync(int conversationId, int limit,
            CancellationToken cancellationToken = default)
        {
            var recentMessages = await _db.Messages.AsNoTracking()
                .Where(item => item.MessagesConversationId == conversationId)
                .OrderByDescending(item => item.MessagesCreatedAt)
                .ThenByDescending(item => item.MessagesId)
                .Take(limit)
                .ToListAsync(cancellationToken);
            recentMessages.Reverse();
            return recentMessages;
        }

        public Task<int> CountMessagesAsync(int conversationId, CancellationToken cancellationToken = default) =>
            _db.Messages.CountAsync(item => item.MessagesConversationId == conversationId, cancellationToken);

        public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) =>
            _db.SaveChangesAsync(cancellationToken);

        public void ClearTracking() => _db.ChangeTracker.Clear();
    }
}
