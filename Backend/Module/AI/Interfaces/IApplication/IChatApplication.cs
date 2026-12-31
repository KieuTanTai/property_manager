using AI.Application.Records;

namespace AI.Interfaces.IApplication
{
    public interface IChatApplication
    {
        Task<IReadOnlyList<ConversationResponse>> GetConversationsAsync(string accountId,
            CancellationToken cancellationToken = default);

        Task<ConversationCreatedResponse> CreateConversationAsync(string accountId, string? requestedTitle,
            CancellationToken cancellationToken = default);

        Task<ConversationResponse?> GetConversationAsync(int conversationId, string accountId,
            CancellationToken cancellationToken = default);

        Task<ConversationStatusResponse?> GetConversationStatusAsync(int conversationId, string accountId,
            CancellationToken cancellationToken = default);

        Task<ConversationMessagesResponse?> GetMessagesAsync(int conversationId, string accountId, int limit, int offset,
            CancellationToken cancellationToken = default);

        Task<SendMessageResponse> SendMessageAsync(int conversationId, string accountId, SendMessageCommand command,
            CancellationToken cancellationToken = default);

        Task FlushPendingMessagesAsync(string accountId, CancellationToken cancellationToken = default);

        Task InvalidatePremiseCacheAsync(IEnumerable<string> premiseIds,
            CancellationToken cancellationToken = default);
    }
}
