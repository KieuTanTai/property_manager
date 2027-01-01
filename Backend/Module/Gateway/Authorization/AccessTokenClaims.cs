using System.Text.Json;

namespace Gateway.Authorization
{
    public sealed class AccessTokenClaims
    {
        private const string NameIdentifierClaim =
            "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier";

        private readonly Dictionary<string, HashSet<string>> _values;

        private AccessTokenClaims(Dictionary<string, HashSet<string>> values)
        {
            _values = values;
        }

        public string? AccountId
        {
            get => GetFirstValue("sub") ?? GetFirstValue(NameIdentifierClaim);
        }

        public bool HasPermission(string permission)
        {
            return _values.TryGetValue("permissions", out var permissions)
                   && permissions.Contains(permission);
        }

        public static AccessTokenClaims Read(string accessToken)
        {
            var claims = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
            var parts = accessToken.Split('.');
            if (parts.Length != 3)
            {
                return new AccessTokenClaims(claims);
            }

            try
            {
                var payload = Convert.FromBase64String(PadBase64Url(parts[1]));
                using var document = JsonDocument.Parse(payload);
                foreach (var claim in document.RootElement.EnumerateObject())
                {
                    var values = claim.Value.ValueKind switch
                    {
                        JsonValueKind.Array => claim.Value.EnumerateArray()
                            .Where(value => value.ValueKind == JsonValueKind.String)
                            .Select(value => value.GetString()!)
                            .ToHashSet(StringComparer.OrdinalIgnoreCase),
                        JsonValueKind.String => new HashSet<string>([claim.Value.GetString()!],
                            StringComparer.OrdinalIgnoreCase),
                        _ => new HashSet<string>(StringComparer.OrdinalIgnoreCase)
                    };
                    claims[claim.Name] = values;
                }
            }
            catch (FormatException)
            {
                return new AccessTokenClaims(claims);
            }
            catch (JsonException)
            {
                return new AccessTokenClaims(claims);
            }

            return new AccessTokenClaims(claims);
        }

        private string? GetFirstValue(string claimName)
        {
            return _values.TryGetValue(claimName, out var values) ? values.FirstOrDefault() : null;
        }

        private static string PadBase64Url(string value)
        {
            var padded = value.Replace('-', '+').Replace('_', '/');
            return (padded.Length % 4) switch
            {
                2 => padded + "==",
                3 => padded + "=",
                _ => padded
            };
        }
    }
}
