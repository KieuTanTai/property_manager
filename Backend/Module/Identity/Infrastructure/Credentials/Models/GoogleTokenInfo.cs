using System.Text.Json;
using System.Text.Json.Serialization;

namespace Identity.Infrastructure.Credentials.Models
{
    internal sealed record GoogleTokenInfo(
        [property: JsonPropertyName("aud")] string? Audience,
        [property: JsonPropertyName("iss")] string? Issuer,
        [property: JsonPropertyName("email_verified")] JsonElement EmailVerified,
        [property: JsonPropertyName("sub")] string? Subject,
        [property: JsonPropertyName("email")] string? Email,
        [property: JsonPropertyName("exp")] JsonElement ExpiresAt);
}
