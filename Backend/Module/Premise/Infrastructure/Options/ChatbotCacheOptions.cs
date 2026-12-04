namespace Premise.Infrastructure.Options
{
    public sealed class ChatbotCacheOptions
    {
        public const string SectionName = "ChatbotCache";

        public string BaseUrl { get; set; } = "http://localhost:8000";
    }
}
