namespace Gateway.Authorization
{
    public readonly record struct AuthorizationDecision(bool IsAllowed, int StatusCode, string? Message)
    {
        public static AuthorizationDecision Allow { get; } = new(true, StatusCodes.Status200OK, null);

        public static AuthorizationDecision Deny(string message,
            int statusCode = StatusCodes.Status403Forbidden)
        {
            return new AuthorizationDecision(false, statusCode, message);
        }
    }
}
