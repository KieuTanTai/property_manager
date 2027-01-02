namespace Gateway.Authorization.Record
{
    public readonly record struct RecordAuthorizationDecision(bool IsAllowed, int StatusCode, string? Message)
    {
        public static RecordAuthorizationDecision Allow { get; } = new(true, StatusCodes.Status200OK, null);

        public static RecordAuthorizationDecision Deny(string message,
            int statusCode = StatusCodes.Status403Forbidden)
        {
            return new RecordAuthorizationDecision(false, statusCode, message);
        }
    }
}
