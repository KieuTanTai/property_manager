using System.Net.Http.Json;
using System.Text.Json;
using Identity.Interfaces.Credentials;

namespace Identity.Infrastructure.Credentials
{
    public sealed class GoogleIdentityTokenValidator(HttpClient httpClient, IConfiguration configuration) : IGoogleIdentityTokenValidator
    {
        private readonly string _clientId = configuration["Google:ClientId"] ?? configuration["VITE_GOOGLE_CLIENT_ID"] ?? "";

        public async Task<GoogleIdentity> ValidateAsync(string idToken, CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(_clientId))
                throw new InvalidOperationException("Google client ID is not configured for Identity.");
            if (string.IsNullOrWhiteSpace(idToken))
                throw new UnauthorizedAccessException("Google credential is missing.");

            using var response = await httpClient.GetAsync(
                $"https://oauth2.googleapis.com/tokeninfo?id_token={Uri.EscapeDataString(idToken)}", cancellationToken);
            if (!response.IsSuccessStatusCode)
                throw new UnauthorizedAccessException("Google credential is invalid or expired.");

            var claims = await response.Content.ReadFromJsonAsync<GoogleTokenInfo>(cancellationToken: cancellationToken);
            if (claims is null || claims.Audience != _clientId ||
                claims.Issuer is not ("accounts.google.com" or "https://accounts.google.com") ||
                !IsTrue(claims.EmailVerified) ||
                string.IsNullOrWhiteSpace(claims.Subject) || string.IsNullOrWhiteSpace(claims.Email) ||
                !TryGetExpiration(claims.ExpiresAt, out var expiresAt) || expiresAt <= DateTimeOffset.UtcNow.ToUnixTimeSeconds())
                throw new UnauthorizedAccessException("Google credential claims could not be validated.");

            return new GoogleIdentity(claims.Subject, claims.Email.Trim().ToLowerInvariant());
        }

        private sealed record GoogleTokenInfo(
            [property: System.Text.Json.Serialization.JsonPropertyName("aud")] string? Audience,
            [property: System.Text.Json.Serialization.JsonPropertyName("iss")] string? Issuer,
            [property: System.Text.Json.Serialization.JsonPropertyName("email_verified")] JsonElement EmailVerified,
            [property: System.Text.Json.Serialization.JsonPropertyName("sub")] string? Subject,
            [property: System.Text.Json.Serialization.JsonPropertyName("email")] string? Email,
            [property: System.Text.Json.Serialization.JsonPropertyName("exp")] JsonElement ExpiresAt);

        private static bool TryGetExpiration(JsonElement value, out long expiration)
        {
            var text = value.ValueKind == JsonValueKind.String ? value.GetString() : value.ToString();
            return long.TryParse(text, out expiration);
        }

        private static bool IsTrue(JsonElement value) => value.ValueKind == JsonValueKind.True ||
                                                         value.ValueKind == JsonValueKind.String && string.Equals(value.GetString(), "true", StringComparison.OrdinalIgnoreCase);
    }
}
