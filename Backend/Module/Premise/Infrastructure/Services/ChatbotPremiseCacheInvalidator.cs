using Microsoft.Extensions.Options;
using Premise.Infrastructure.Options;
using Premise.Interfaces.Services;
using Shared.Logging;

namespace Premise.Infrastructure.Services
{
    public sealed class ChatbotPremiseCacheInvalidator(
        HttpClient httpClient,
        IOptions<ChatbotCacheOptions> chatbotOptions,
        IOptions<InternalApiOptions> internalApiOptions,
        ILogger<ChatbotPremiseCacheInvalidator> logger,
        ILogPool logPool) : IChatbotPremiseCacheInvalidator
    {
        private const string Module = "Premise";

        private const string Layer = "Infrastructure/Services";

        private readonly ChatbotCacheOptions _chatbotOptions = chatbotOptions.Value;

        private readonly InternalApiOptions _internalApiOptions = internalApiOptions.Value;

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<ChatbotPremiseCacheInvalidator> _logger = logger;

        public async Task RemovePremisesAsync(
            IEnumerable<Guid> premiseIds,
            CancellationToken cancellationToken = default)
        {
            var ids = premiseIds.Where(id => id != Guid.Empty).Distinct().ToArray();
            if (ids.Length == 0)
            {
                return;
            }

            if (string.IsNullOrWhiteSpace(_internalApiOptions.Key))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Chatbot premise cache was not invalidated because the internal API key is missing.");
                return;
            }

            using var request = new HttpRequestMessage(
                HttpMethod.Post,
                $"{_chatbotOptions.BaseUrl.TrimEnd('/')}/api/internal/premises/cache/invalidate/");
            request.Headers.Add("X-Internal-Api-Key", _internalApiOptions.Key);
            request.Content = JsonContent.Create(new { premiseIds = ids.Select(id => id.ToString()).ToArray() });

            try
            {
                using var response = await httpClient.SendAsync(request, cancellationToken);
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogLayerWarning(_logPool, Module, Layer,
                        $"Chatbot premise cache invalidation failed with HTTP {(int)response.StatusCode}.");
                }
            }
            catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    $"Chatbot premise cache could not be reached for invalidation: {exception.Message}");
            }
        }
    }
}