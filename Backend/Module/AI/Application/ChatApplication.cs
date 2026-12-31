using AI.Application.Exceptions;
using AI.Interfaces.IRepository;
using AI.Interfaces.IApplication;
using AI.Interfaces.Services;
using AI.Application.Records;
using AI.Models;
using AI.Application.Options;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Shared.Logging;

namespace AI.Application
{
public sealed class ChatApplication(
        IChatRepository chatRepository,
        IChatMessageBatcher messageBatcher,
        IPremiseConsultationService consultationService,
        IOptions<GeminiOptions> geminiOptions,
        ILogPool logPool) : IChatApplication
    {
        private const string Module = "AI";
        private const string Layer = "Application";
        private const string WelcomeMessage = "Tôi là trợ lý tư vấn mặt bằng. Bạn muốn tìm hiểu điều gì?";
        private readonly IChatRepository _chatRepository = chatRepository;
        private readonly IChatMessageBatcher _messageBatcher = messageBatcher;
        private readonly IPremiseConsultationService _consultationService = consultationService;
        private readonly GeminiOptions _geminiOptions = geminiOptions.Value;
        private readonly ILogPool _logPool = logPool;

    public async Task<IReadOnlyList<ConversationResponse>> GetConversationsAsync(string accountId,
            CancellationToken cancellationToken = default)
        {
            var conversations = await _chatRepository.GetByAccountIdAsync(accountId, cancellationToken);
        return
        [
            .. conversations.Select(conversation => new ConversationResponse(
                conversation.ConversationsId, conversation.ConversationsTitle, "ready"))
        ];
        }

    public async Task<ConversationCreatedResponse> CreateConversationAsync(string accountId, string? requestedTitle,
            CancellationToken cancellationToken = default)
        {
            var title = string.IsNullOrWhiteSpace(requestedTitle) ? "Tư vấn mặt bằng" : requestedTitle.Trim();
            title = title[..Math.Min(title.Length, 255)];
            var conversation = await _chatRepository.GetByAccountIdTrackedAsync(accountId, cancellationToken);
            if (conversation is not null)
            {
                return new ConversationCreatedResponse(conversation.ConversationsId, conversation.ConversationsTitle, "ready");
            }
            conversation = new ConversationModel(accountId, title);
            await _chatRepository.AddConversationAsync(conversation, cancellationToken);
            var created = false;
            try
            {
                await _chatRepository.SaveChangesAsync(cancellationToken);
                created = true;
            }
            catch (DbUpdateException)
            {
                _chatRepository.ClearTracking();
                conversation = await _chatRepository.GetByAccountIdTrackedAsync(accountId, cancellationToken)
                               ?? throw new InvalidOperationException("Could not create or load the conversation.");
            }
            if (!created)
            {
                return new ConversationCreatedResponse(conversation.ConversationsId, conversation.ConversationsTitle, "ready");
            }
            await _messageBatcher.EnqueueAsync(accountId,
                new MessageModel(conversation.ConversationsId, false, WelcomeMessage), cancellationToken);

            return new ConversationCreatedResponse(conversation.ConversationsId, conversation.ConversationsTitle, "ready");
        }

    public async Task<ConversationResponse?> GetConversationAsync(int conversationId, string accountId,
            CancellationToken cancellationToken = default)
        {
            var conversation = await _chatRepository.GetByIdAndAccountIdAsync(
                conversationId, accountId, cancellationToken);
            return conversation is null
                ? null
            : new ConversationResponse(conversation.ConversationsId, conversation.ConversationsTitle, "ready");
        }

    public async Task<ConversationStatusResponse?> GetConversationStatusAsync(int conversationId, string accountId,
            CancellationToken cancellationToken = default)
    {
        return await _chatRepository.GetByIdAndAccountIdAsync(conversationId, accountId, cancellationToken) is null ? null : new ConversationStatusResponse(conversationId, "ready");
    }

    public async Task<ConversationMessagesResponse?> GetMessagesAsync(int conversationId, string accountId, int limit, int offset,
            CancellationToken cancellationToken = default)
        {
            var conversation = await _chatRepository.GetByIdAndAccountIdAsync(
                conversationId, accountId, cancellationToken);
            if (conversation is null)
            {
                return null;
            }

            limit = Math.Clamp(limit, 1, 100);
            offset = Math.Max(0, offset);
            var pendingBefore = _messageBatcher.GetPendingMessages(accountId, conversationId);
            var databaseOffset = Math.Max(0, offset - pendingBefore.Count);
            var databaseLimit = (int)Math.Min(int.MaxValue - databaseOffset, (long)limit + pendingBefore.Count);
            var databaseMessages = await _chatRepository.GetMessagesAsync(
                conversationId, databaseOffset, databaseLimit, cancellationToken);
            var total = await _chatRepository.CountMessagesAsync(conversationId, cancellationToken);
            var pendingAfter = _messageBatcher.GetPendingMessages(accountId, conversationId);
            var cachedMessages = MergeMessages(pendingBefore, pendingAfter);
            var requiredDatabaseOffset = Math.Max(0, offset - cachedMessages.Count);
            var requiredDatabaseLimit = (int)Math.Min(int.MaxValue - requiredDatabaseOffset,
                (long)limit + cachedMessages.Count);
            if (requiredDatabaseOffset != databaseOffset || requiredDatabaseLimit > databaseLimit)
            {
                databaseMessages = await _chatRepository.GetMessagesAsync(
                    conversationId, requiredDatabaseOffset, requiredDatabaseLimit, cancellationToken);
            }
            var messages = MergeMessages(databaseMessages, cachedMessages)
                .Skip(offset)
                .Take(limit)
                .ToArray();
            total += cachedMessages.Count(message => message.MessagesId == 0);
            total = Math.Max(total, offset + messages.Length);
        var items = messages.Select((message, index) => new MessageResponse(
            message.MessagesId > 0 ? message.MessagesId : -index - 1,
            conversationId,
            message.MessagesIsUserSend ? "user" : "assistant",
            message.MessagesContent,
            message.MessagesCreatedAt)).ToArray();
        return new ConversationMessagesResponse(conversationId, conversation.ConversationsTitle, items, items.Length, total);
        }

    public async Task<SendMessageResponse> SendMessageAsync(int conversationId, string accountId,
            SendMessageCommand command, CancellationToken cancellationToken = default)
        {
            var content = command.UserInput ?? command.Content;
            if (string.IsNullOrWhiteSpace(content))
            {
                throw new ChatRequestException(400, "INVALID_QUESTION", "Vui lòng nhập câu hỏi cần tư vấn.");
            }

            var conversation = await _chatRepository.GetByIdAndAccountIdAsync(
                conversationId, accountId, cancellationToken);
            if (conversation is null)
            {
                throw new ChatRequestException(404, "CONVERSATION_NOT_FOUND", "Không tìm thấy phiên tư vấn.");
            }

            var question = content.Trim();
            var priorMessages = await GetRecentMessagesAsync(accountId, conversationId, 6, cancellationToken);
            var userMessage = new MessageModel(conversationId, true, question);
            await _messageBatcher.EnqueueAsync(accountId, userMessage, cancellationToken);

            try
            {
                var history = priorMessages.Select(message =>
                    (message.MessagesIsUserSend ? "user" : "assistant", message.MessagesContent)).ToArray();
                var result = await _consultationService.AnswerAsync(
                    question, history, cancellationToken);
                var assistantMessage = new MessageModel(conversationId, false, result.Answer);
                await _messageBatcher.EnqueueAsync(accountId, assistantMessage, cancellationToken);

            return new SendMessageResponse(
                conversationId,
                userMessage.MessagesId,
                assistantMessage.MessagesId,
                result.Answer,
                result.Answer,
                "gemini",
                _geminiOptions.Model,
                "premise-rag",
                result.Hits);
            }
            catch (ChatRequestException)
            {
                throw;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception exception)
            {
                var diagnostic = exception is HttpRequestException httpException
                    ? httpException.Message
                    : exception.GetType().Name;
                _logPool.Add(Module, Layer, "ChatApplication.cs", nameof(SendMessageAsync), "Error",
                    $"Premise consultation failed for conversation {conversationId}: {diagnostic}", exception);
                throw new ChatRequestException(503, "CONSULTATION_UNAVAILABLE",
                    "Hiện chưa thể tạo câu trả lời. Vui lòng thử lại sau.", exception);
            }
        }

    public Task InvalidatePremiseCacheAsync(IEnumerable<string> premiseIds,
        CancellationToken cancellationToken = default) =>
        _consultationService.RemovePremisesFromCacheAsync(premiseIds, cancellationToken);

    public Task FlushPendingMessagesAsync(string accountId, CancellationToken cancellationToken = default) =>
        _messageBatcher.FlushAsync(accountId, cancellationToken);

    private async Task<IReadOnlyList<MessageModel>> GetRecentMessagesAsync(string accountId, int conversationId,
        int limit, CancellationToken cancellationToken)
    {
        var pendingBefore = _messageBatcher.GetPendingMessages(accountId, conversationId);
        var databaseMessages = await _chatRepository.GetRecentMessagesAsync(
            conversationId, limit, cancellationToken);
        var pendingAfter = _messageBatcher.GetPendingMessages(accountId, conversationId);
        return
        [
            .. MergeMessages(databaseMessages, pendingBefore, pendingAfter)
                .TakeLast(limit)
        ];
    }

    private static IReadOnlyList<MessageModel> MergeMessages(params IEnumerable<MessageModel>[] sources)
    {
        var messages = new List<MessageModel>();
        var persistedIds = new HashSet<int>();
        var pendingMessages = new HashSet<MessageModel>(ReferenceEqualityComparer.Instance);
        foreach (var message in sources.SelectMany(source => source))
        {
            var isNew = message.MessagesId > 0
                ? persistedIds.Add(message.MessagesId)
                : pendingMessages.Add(message);
            if (isNew)
            {
                messages.Add(message);
            }
        }

        return
        [
            .. messages.OrderBy(message => message.MessagesCreatedAt)
                .ThenBy(message => message.MessagesId == 0 ? int.MaxValue : message.MessagesId)
        ];
    }
    }
}
