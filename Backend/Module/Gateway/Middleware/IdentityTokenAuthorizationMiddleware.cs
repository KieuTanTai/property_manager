using System.Net;
using System.Text.Json;
using Gateway.Interfaces.Authorization;
using Shared.Logging;

namespace Gateway.Middleware
{
    public sealed class IdentityTokenAuthorizationMiddleware(
        RequestDelegate next,
        IIdentityTokenAuthorizationService tokenAuthorizationService,
        ILogger<IdentityTokenAuthorizationMiddleware> logger,
        ILogPool logPool)
    {
        private const string AuthenticatedAccountIdItemKey = "Gateway.AuthenticatedAccountId";

        private const string Module = "Gateway";

        private const string Layer = "Middleware";

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<IdentityTokenAuthorizationMiddleware> _logger = logger;

        private readonly RequestDelegate _next = next;

        private readonly IIdentityTokenAuthorizationService _tokenAuthorizationService = tokenAuthorizationService;

        public async Task InvokeAsync(HttpContext context)
        {
            await ProcessRequestAsync(context);
        }

        private async Task ProcessRequestAsync(HttpContext context)
        {
            if (IsPublicEndpoint(context.Request.Method, context.Request.Path))
            {
                await _next(context);
                return;
            }

            var authorizationHeader = context.Request.Headers.Authorization.ToString();
            var accessToken = authorizationHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
                ? authorizationHeader["Bearer ".Length..].Trim()
                : context.Request.Query["access_token"].ToString().Trim();

            if (string.IsNullOrWhiteSpace(accessToken))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Request rejected because a bearer access token is missing.");
                await RejectAsync(context, StatusCodes.Status401Unauthorized, "Bearer access token is required.");
                return;
            }
            var statusCode = await _tokenAuthorizationService.AuthorizeAsync(accessToken, context.RequestAborted);
            if (statusCode is null)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Request rejected because the identity module could not be reached.");
                await RejectAsync(context, StatusCodes.Status503ServiceUnavailable, "Identity module is unavailable.");
                return;
            }

            if (statusCode != HttpStatusCode.NoContent)
            {
                if (statusCode == HttpStatusCode.Forbidden)
                {
                    _logger.LogLayerError(_logPool, Module, Layer,
                        new InvalidOperationException("Identity rejected the Gateway API key."),
                        "Request rejected because Gateway and Identity internal API keys do not match.");
                    await RejectAsync(context, StatusCodes.Status503ServiceUnavailable,
                        "Gateway and Identity internal API keys do not match.");
                    return;
                }

                _logger.LogLayerWarning(_logPool, Module, Layer, $"Request rejected because the access token is invalid. Identity module returned {statusCode}.");
                await RejectAsync(context, StatusCodes.Status401Unauthorized, "Access token is invalid.");
                return;
            }

            var accountId = TryGetAccountId(accessToken);
            var gatewayApiKey = context.RequestServices
                .GetRequiredService<IConfiguration>()["INTERNAL_GATEWAY_API_KEY"];
            if (!Guid.TryParse(accountId, out _) || string.IsNullOrWhiteSpace(gatewayApiKey))
            {
                await RejectAsync(context, StatusCodes.Status401Unauthorized,
                    "Authenticated account identity could not be established.");
                return;
            }

            context.Request.Headers["X-Authenticated-Account-Id"] = accountId;
            context.Request.Headers["X-Internal-Gateway-Key"] = gatewayApiKey;
            context.Items[AuthenticatedAccountIdItemKey] = accountId;

            if (HttpMethods.IsPost(context.Request.Method)
                && IsTicketCreationEndpoint(context.Request.Path))
            {
                var claims = ReadTokenClaims(accessToken);
                if (!claims.TryGetValue("roles", out var roles) || roles.Count == 0)
                {
                    await RejectAsync(context, StatusCodes.Status403Forbidden,
                        "An assigned role is required to create tickets.");
                    return;
                }

                if (await RequestContainsViolationTicketAsync(context.Request)
                    && (!claims.TryGetValue("permissions", out var permissions)
                        || !permissions.Contains("TICKET_VIOLATION_CREATE", StringComparer.OrdinalIgnoreCase)))
                {
                    await RejectAsync(context, StatusCodes.Status403Forbidden,
                        "TICKET_VIOLATION_CREATE permission is required.");
                    return;
                }
            }

            await _next(context);
        }

        private static bool IsTicketCreationEndpoint(PathString path)
        {
            return path.Equals("/api/ticket", StringComparison.OrdinalIgnoreCase)
                   || path.Equals("/api/ticket/batch", StringComparison.OrdinalIgnoreCase);
        }

        private static Dictionary<string, List<string>> ReadTokenClaims(string accessToken)
        {
            var parts = accessToken.Split('.');
            if (parts.Length != 3)
            {
                return new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            }

            using var document = JsonDocument.Parse(Convert.FromBase64String(PadBase64Url(parts[1])));
            var claims = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            foreach (var property in document.RootElement.EnumerateObject())
            {
                if (property.Value.ValueKind == JsonValueKind.Array)
                {
                    claims[property.Name] = property.Value.EnumerateArray()
                        .Where(value => value.ValueKind == JsonValueKind.String)
                        .Select(value => value.GetString()!)
                        .ToList();
                }
                else if (property.Value.ValueKind == JsonValueKind.String)
                {
                    claims[property.Name] = [property.Value.GetString()!];
                }
            }

            return claims;
        }

        private static async Task<bool> RequestContainsViolationTicketAsync(HttpRequest request)
        {
            request.EnableBuffering();
            try
            {
                using var document = await JsonDocument.ParseAsync(request.Body,
                    cancellationToken: request.HttpContext.RequestAborted);
                request.Body.Position = 0;

                return document.RootElement.ValueKind switch
                {
                    JsonValueKind.Object => IsViolationTicket(document.RootElement),
                    JsonValueKind.Array => document.RootElement.EnumerateArray().Any(IsViolationTicket),
                    _ => false
                };
            }
            catch (JsonException)
            {
                request.Body.Position = 0;
                return false;
            }
        }

        private static bool IsViolationTicket(JsonElement ticket)
        {
            if (!ticket.TryGetProperty("type", out var type))
            {
                return false;
            }

            return type.ValueKind == JsonValueKind.String
                ? string.Equals(type.GetString(), "Violation", StringComparison.OrdinalIgnoreCase)
                : type.ValueKind == JsonValueKind.Number && type.TryGetInt32(out var value) && value == 2;
        }

        private static string? TryGetAccountId(string accessToken)
        {
            var parts = accessToken.Split('.');
            if (parts.Length != 3)
            {
                return null;
            }

            var payload = Convert.FromBase64String(PadBase64Url(parts[1]));
            using var document = JsonDocument.Parse(payload);
            var root = document.RootElement;
            if (root.TryGetProperty("sub", out var sub))
            {
                return sub.GetString();
            }
            return root.TryGetProperty("http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier",
                out var nameIdentifier)
                ? nameIdentifier.GetString()
                : null;
        }

        private static string PadBase64Url(string value)
        {
            var padded = value.Replace('-', '+').Replace('_', '/');
            return (padded.Length % 4) switch
            {
                2 => padded + "==",
                3 => padded + "=",
                _ => padded
            };
        }

        private static bool IsPublicEndpoint(string method, PathString path)
        {
            if (path.Equals("/api/account/login", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/account/login/google", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/account/register", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/account/session-instance", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (HttpMethods.IsPost(method)
                && path.Equals("/api/contact/consultation", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (!HttpMethods.IsGet(method))
            {
                return false;
            }

            return path.Equals("/api/contact", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/premise", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/location", StringComparison.OrdinalIgnoreCase);
        }

        private static async Task RejectAsync(HttpContext context, int statusCode, string message)
        {
            context.Response.StatusCode = statusCode;
            await context.Response.WriteAsJsonAsync(new { error = message }, context.RequestAborted);
        }
    }
}
