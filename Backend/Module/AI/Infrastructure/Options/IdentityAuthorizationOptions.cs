namespace AI.Infrastructure.Options
{
    public sealed class IdentityAuthorizationOptions
    {
        public const string SectionName = "IdentityAuthorization";

        public string AuthorizeUrl { get; set; } = string.Empty;
        public string ApiKey { get; set; } = string.Empty;
        public bool SkipTlsValidation { get; set; }
    }
}
