using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;

namespace Shared.Security
{
    public static class AuthenticatedGatewayRequest
    {
        public static bool HasValidGatewayKey(HttpRequest request, IConfiguration configuration)
        {
            var expectedKey = configuration["INTERNAL_GATEWAY_API_KEY"];
            var providedKey = request.Headers["X-Internal-Gateway-Key"].ToString();
            if (string.IsNullOrWhiteSpace(expectedKey) || string.IsNullOrWhiteSpace(providedKey))
            {
                return false;
            }

            var expectedBytes = Encoding.UTF8.GetBytes(expectedKey);
            var providedBytes = Encoding.UTF8.GetBytes(providedKey);
            return expectedBytes.Length == providedBytes.Length
                   && CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes);
        }

        public static bool TryGetAuthenticatedAccountId(
            HttpRequest request,
            IConfiguration configuration,
            out Guid accountId)
        {
            accountId = Guid.Empty;
            return HasValidGatewayKey(request, configuration)
                   && Guid.TryParse(request.Headers["X-Authenticated-Account-Id"], out accountId);
        }

        public static bool TryGetIdentity(
            HttpRequest request,
            IConfiguration configuration,
            out Guid accountId,
            out HashSet<string> roles,
            out HashSet<string> permissions)
        {
            roles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            permissions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            if (!TryGetAuthenticatedAccountId(request, configuration, out accountId))
            {
                return false;
            }

            var authorization = request.Headers.Authorization.ToString();
            if (!authorization.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            var tokenParts = authorization["Bearer ".Length..].Split('.');
            if (tokenParts.Length != 3)
            {
                return false;
            }

            try
            {
                var payload = tokenParts[1].Replace('-', '+').Replace('_', '/');
                payload += (payload.Length % 4) switch { 2 => "==", 3 => "=", _ => "" };
                using var document = JsonDocument.Parse(Convert.FromBase64String(payload));
                ReadClaimValues(document.RootElement, "roles", roles);
                ReadClaimValues(document.RootElement, "permissions", permissions);
                return true;
            }
            catch (ArgumentOutOfRangeException)
            {
                return false;
            }
            catch (FormatException)
            {
                return false;
            }
            catch (JsonException)
            {
                return false;
            }
        }

        private static void ReadClaimValues(JsonElement payload, string name, HashSet<string> values)
        {
            if (!payload.TryGetProperty(name, out var claim))
            {
                return;
            }

            switch (claim.ValueKind)
            {
                case JsonValueKind.Array:
                    foreach (var item in claim.EnumerateArray().Where(item =>
                                 item.ValueKind == JsonValueKind.String
                                 && !string.IsNullOrWhiteSpace(item.GetString())))
                    {
                        values.Add(item.GetString()!);
                    }
                    break;
                case JsonValueKind.String when !string.IsNullOrWhiteSpace(claim.GetString()):
                    values.Add(claim.GetString()!);
                    break;
                case JsonValueKind.Undefined:
                case JsonValueKind.Object:
                case JsonValueKind.Number:
                case JsonValueKind.True:
                case JsonValueKind.False:
                case JsonValueKind.Null:
                default:
                    throw new ArgumentOutOfRangeException(nameof(name),
                        $"Unexpected claim value kind for {name}.");
            }
        }
    }
}
