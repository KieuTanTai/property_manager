using System.Net.Http.Json;
using System.Text.Json;
using AI.Application.Options;
using AI.Interfaces.Services;
using Microsoft.Extensions.Options;

namespace AI.Infrastructure.Services
{
    public sealed class GeminiClient(HttpClient httpClient, IOptions<GeminiOptions> options) : IGeminiClient
    {
        private readonly GeminiOptions _options = options.Value;
        private readonly HttpClient _httpClient = httpClient;

        public async Task<IReadOnlyList<float[]>> EmbedAsync(IReadOnlyList<string> texts, string model,
            CancellationToken cancellationToken = default)
        {
            var requests = texts.Select(text => new
            {
                model = $"models/{model}",
                content = new { parts = new[] { new { text } } }
            }).ToArray();
            using var response = await PostJsonAsync(
                BuildUrl(model, "batchEmbedContents"), new { requests }, cancellationToken);
            await EnsureSuccessStatusCodeAsync(response, model, "batchEmbedContents", cancellationToken);
            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (!document.RootElement.TryGetProperty("embeddings", out var embeddings)
                || embeddings.ValueKind != JsonValueKind.Array)
            {
                throw new InvalidOperationException("Gemini returned no embeddings.");
            }

            return
            [
                .. embeddings.EnumerateArray().Select(embedding =>
                    embedding.GetProperty("values").EnumerateArray().Select(value => value.GetSingle()).ToArray())
            ];
        }

        public async Task<string> GenerateTextAsync(string model, string systemInstruction, string prompt,
            CancellationToken cancellationToken = default)
        {
            var payload = new
            {
                systemInstruction = new { parts = new[] { new { text = systemInstruction } } },
                contents = new[] { new { role = "user", parts = new[] { new { text = prompt } } } }
            };
            return await GenerateAsync(model, payload, cancellationToken);
        }

        public async Task<string> DescribeImageAsync(string model, string systemInstruction, string instruction,
            string mimeType, byte[] image, CancellationToken cancellationToken = default)
        {
            var payload = new
            {
                systemInstruction = new { parts = new[] { new { text = systemInstruction } } },
                contents = new[]
                {
                    new
                    {
                        role = "user",
                        parts = new object[]
                        {
                            new { text = instruction },
                            new { inlineData = new { mimeType, data = Convert.ToBase64String(image) } }
                        }
                    }
                }
            };
            return await GenerateAsync(model, payload, cancellationToken);
        }

        private async Task<string> GenerateAsync(string model, object payload, CancellationToken cancellationToken)
        {
            using var response = await PostJsonAsync(BuildUrl(model, "generateContent"), payload,
                cancellationToken);
            await EnsureSuccessStatusCodeAsync(response, model, "generateContent", cancellationToken);
            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            if (!document.RootElement.TryGetProperty("candidates", out var candidates)
                || candidates.ValueKind != JsonValueKind.Array || candidates.GetArrayLength() == 0)
            {
                throw new InvalidOperationException("Gemini returned no response candidates.");
            }

            var parts = candidates[0].GetProperty("content").GetProperty("parts");
            var text = string.Join("\n", parts.EnumerateArray()
                .Where(part => part.TryGetProperty("text", out _))
                .Select(part => part.GetProperty("text").GetString()));
            return string.IsNullOrWhiteSpace(text) ? throw new InvalidOperationException("Gemini returned an empty response.") : text.Trim();
        }

        private string BuildUrl(string model, string operation)
        {
            return string.IsNullOrWhiteSpace(_options.ApiKey) ? throw new InvalidOperationException("GEMINI_API_KEY is not configured.") : $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:{operation}";
        }

        private async Task<HttpResponseMessage> PostJsonAsync(string url, object payload,
            CancellationToken cancellationToken)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, url);
            request.Content = JsonContent.Create(payload);
            request.Headers.Add("x-goog-api-key", _options.ApiKey);
            return await _httpClient.SendAsync(request, cancellationToken);
        }

        private static async Task EnsureSuccessStatusCodeAsync(HttpResponseMessage response, string model,
            string operation, CancellationToken cancellationToken)
        {
            if (response.IsSuccessStatusCode)
            {
                return;
            }

            var detail = "No error details were returned.";
            try
            {
                await using var errorStream = await response.Content.ReadAsStreamAsync(cancellationToken);
                using var errorDocument = await JsonDocument.ParseAsync(errorStream,
                    cancellationToken: cancellationToken);
                if (errorDocument.RootElement.TryGetProperty("error", out var error)
                    && error.TryGetProperty("message", out var message)
                    && message.ValueKind == JsonValueKind.String)
                {
                    detail = message.GetString() ?? detail;
                }
            }
            catch (JsonException)
            {
                // Keep the diagnostic safe and concise if the provider returns a non-JSON error body.
            }

            if (detail.Length > 500)
            {
                detail = detail[..500];
            }

            throw new HttpRequestException(
                $"Gemini {operation} for model '{model}' returned HTTP {(int)response.StatusCode} " +
                $"({response.StatusCode}): {detail}", null, response.StatusCode);
        }
    }
}
