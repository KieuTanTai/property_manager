using AI.Models;

namespace AI.Interfaces.IApplication
{
    public interface IChatMessageBatcher
    {
        Task EnqueueAsync(string accountId, MessageModel message,
            CancellationToken cancellationToken = default);

        Task FlushAsync(string accountId, CancellationToken cancellationToken = default);

        IReadOnlyList<MessageModel> GetPendingMessages(string accountId, int conversationId);
    }
}
