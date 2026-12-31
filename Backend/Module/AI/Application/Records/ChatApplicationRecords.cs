using AI.Interfaces.Services.Records;

namespace AI.Application.Records
{
    public sealed record ConversationResponse(int Id, string Title, string Status);

    public sealed record ConversationCreatedResponse(int ConversationId, string Title, string Status);

    public sealed record ConversationStatusResponse(int ConversationId, string Status);

    public sealed record MessageResponse(int Id, int ConversationId, string Role, string Content, DateTime CreatedAt);

    public sealed record ConversationMessagesResponse(
        int ConversationId,
        string ConversationTitle,
        IReadOnlyList<MessageResponse> Messages,
        int Count,
        int Total);

        public sealed record SendMessageCommand(string? UserInput, string? Content);

    public sealed record SendMessageResponse(
        int ConversationId,
        int UserMessageId,
        int AssistantMessageId,
        string AssistantMessage,
        string Assistant,
        string Provider,
        string Model,
        string PipelineType,
        IReadOnlyList<RetrievalHit> RetrievalHits);
}
