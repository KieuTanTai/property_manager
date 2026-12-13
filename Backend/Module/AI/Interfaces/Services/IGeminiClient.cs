namespace AI.Interfaces.Services
{
    public interface IGeminiClient
    {
        Task<IReadOnlyList<float[]>> EmbedAsync(IReadOnlyList<string> texts, string model,
            CancellationToken cancellationToken = default);

        Task<string> GenerateTextAsync(string model, string systemInstruction, string prompt,
            CancellationToken cancellationToken = default);

        Task<string> DescribeImageAsync(string model, string systemInstruction, string instruction,
            string mimeType, byte[] image, CancellationToken cancellationToken = default);
    }
}
