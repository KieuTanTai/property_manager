using System.Text.Json;
using System.Text.Json.Serialization;

namespace AI.Presentation.Records
{
    public sealed record CreateConversationRequest(string? Title);

    public sealed record SendMessageRequest(string? UserInput, string? Content);

    public sealed record InvalidatePremiseCacheRequest(
        [property: JsonPropertyName("premiseIds")] List<string>? PremiseIds);
}
