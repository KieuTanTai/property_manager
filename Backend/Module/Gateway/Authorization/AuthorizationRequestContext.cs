using Gateway.Authorization.Record;

namespace Gateway.Authorization
{
    public sealed class AuthorizationRequestContext(
        HttpContext httpContext,
        AccessTokenClaims claims,
        Guid accountId)
    {
        public HttpContext HttpContext { get; } = httpContext;

        private AccessTokenClaims Claims { get; } = claims;

        public Guid AccountId { get; } = accountId;

        public bool HasPermission(string permission) => Claims.HasPermission(permission);

        public RecordAuthorizationDecision RequireAny(string message, params string[] permissions)
        {
            return permissions.Any(HasPermission)
                ? RecordAuthorizationDecision.Allow
                : RecordAuthorizationDecision.Deny(message);
        }

        public RecordAuthorizationDecision RequireAll(string message, params string[] permissions)
        {
            return permissions.All(HasPermission)
                ? RecordAuthorizationDecision.Allow
                : RecordAuthorizationDecision.Deny(message);
        }

        public bool IsAuthenticatedAccount(string? accountId)
        {
            return Guid.TryParse(accountId, out var parsedAccountId) && parsedAccountId == AccountId;
        }

        public static string? GetAccountIdFromPath(PathString path, string routePrefix)
        {
            var value = path.Value ?? string.Empty;
            if (!value.StartsWith(routePrefix, StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            var valueAfterPrefix = value[routePrefix.Length..]
                .Split('/', StringSplitOptions.RemoveEmptyEntries)
                .FirstOrDefault();
            return Guid.TryParse(valueAfterPrefix, out var accountId) ? accountId.ToString("D") : null;
        }
    }
}
