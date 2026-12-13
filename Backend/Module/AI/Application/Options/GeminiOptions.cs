namespace AI.Application.Options
{
    public sealed class GeminiOptions
    {
        public const string SectionName = "Gemini";

        public string ApiKey { get; set; } = string.Empty;
        public string Model { get; set; } = "gemini-2.5-flash";
        public string EmbeddingModel { get; set; } = "gemini-embedding-001";
        public int TimeoutSeconds { get; set; } = 60;
    }
}
