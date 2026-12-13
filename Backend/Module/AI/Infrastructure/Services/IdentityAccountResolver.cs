using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AI.Infrastructure.Options;
using AI.Interfaces.Services;
using AI.Interfaces.Services.Records;
using Microsoft.Extensions.Options;
using Shared.Logging;

namespace AI.Infrastructure.Services
{
    public sealed class IdentityAccountResolver(
        HttpClient httpClient,
        IOptions<IdentityAuthorizationOptions> options,
        ILogPool logPool) : IIdentityAccountResolver
    {
        private const string Module = "AI";
        private const string Layer = "Infrastructure/Services";
        private readonly HttpClient _httpClient = httpClient;
        private readonly IdentityAuthorizationOptions _options = options.Value;
        private readonly ILogPool _logPool = logPool;

        public async Task<AccountResolution> ResolveAsync(string? authorizationHeader,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(authorizationHeader)
                || !authorizationHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                return new AccountResolution(null, 401, "AUTHENTICATION_REQUIRED",
                    "Vui lòng đăng nhập để sử dụng tư vấn.");
            }

            if (string.IsNullOrWhiteSpace(_options.ApiKey) || string.IsNullOrWhiteSpace(_options.AuthorizeUrl))
            {
                _logPool.Add(Module, Layer, "IdentityAccountResolver.cs", nameof(ResolveAsync), "Error",
                    "AI Identity authorization is not configured.");
                return new AccountResolution(null, 503, "AUTHENTICATION_UNAVAILABLE",
                    "Dịch vụ xác thực chưa được cấu hình.");
            }

            var token = authorizationHeader[7..].Trim();
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, _options.AuthorizeUrl);
                request.Content = JsonContent.Create(new { accessToken = token });
                request.Headers.Add("X-Internal-Gateway-Key", _options.ApiKey);
                using var response = await _httpClient.SendAsync(request, cancellationToken);
                if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                {
                    return new AccountResolution(null, 401, "INVALID_ACCESS_TOKEN",
                        "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
                }
                if (response.StatusCode != HttpStatusCode.NoContent)
                {
                    _logPool.Add(Module, Layer, "IdentityAccountResolver.cs", nameof(ResolveAsync), "Error",
                        $"Identity authorization returned HTTP {(int)response.StatusCode}.");
                    return new AccountResolution(null, 503, "AUTHENTICATION_UNAVAILABLE",
                        "Không thể xác thực phiên đăng nhập.");
                }
            }
            catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
            {
                _logPool.Add(Module, Layer, "IdentityAccountResolver.cs", nameof(ResolveAsync), "Error",
                    "Could not reach Identity authorization endpoint.", exception);
                return new AccountResolution(null, 503, "AUTHENTICATION_UNAVAILABLE",
                    "Không thể kết nối dịch vụ xác thực.");
            }

            var accountId = ReadSubject(token);
            if (!Guid.TryParse(accountId, out var parsedAccountId))
            {
                return new AccountResolution(null, 401, "INVALID_ACCESS_TOKEN",
                    "Phiên đăng nhập không hợp lệ.");
            }
            return new AccountResolution(parsedAccountId.ToString("D"));
        }

        private static string? ReadSubject(string token)
        {
            var tokenParts = token.Split('.');
            if (tokenParts.Length != 3)
            {
                return null;
            }

            try
            {
                var payload = tokenParts[1].Replace('-', '+').Replace('_', '/');
                payload = payload.PadRight(payload.Length + ((4 - payload.Length % 4) % 4), '=');
                using var document = JsonDocument.Parse(Convert.FromBase64String(payload));
                return document.RootElement.TryGetProperty("sub", out var subject)
                    ? subject.GetString()
                    : null;
            }
            catch (Exception exception) when (exception is FormatException or JsonException or InvalidOperationException)
            {
                return null;
            }
        }
    }
}
