using AI.Models;

namespace AI.Interfaces.IRepository
{
    public interface IChatRepository
    {
        Task<IReadOnlyList<ConversationModel>> GetByAccountIdAsync(string accountId,
            CancellationToken cancellationToken = default);

        Task<ConversationModel?> GetByIdAndAccountIdAsync(int conversationId, string accountId,
            CancellationToken cancellationToken = default);

        Task<ConversationModel?> GetByAccountIdTrackedAsync(string accountId,
            CancellationToken cancellationToken = default);

        Task AddConversationAsync(ConversationModel conversation, CancellationToken cancellationToken = default);
        Task AddMessageAsync(MessageModel message, CancellationToken cancellationToken = default);
        Task AddMessagesAsync(IReadOnlyCollection<MessageModel> messages,
            CancellationToken cancellationToken = default);

        Task<IReadOnlyList<MessageModel>> GetMessagesAsync(int conversationId, int offset, int limit,
            CancellationToken cancellationToken = default);

        Task<IReadOnlyList<MessageModel>> GetRecentMessagesAsync(int conversationId, int limit,
            CancellationToken cancellationToken = default);

        Task<int> CountMessagesAsync(int conversationId, CancellationToken cancellationToken = default);
        Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
        void ClearTracking();
    }
}
