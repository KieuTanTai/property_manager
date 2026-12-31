using System.Net;
using Gateway.Authorization;
using Gateway.Interfaces.Authorization;
using Shared.Logging;

namespace Gateway.Middleware
{
    public sealed class IdentityTokenAuthorizationMiddleware(
        RequestDelegate next,
        IIdentityTokenAuthorizationService tokenAuthorizationService,
        IApiPermissionAuthorizer permissionAuthorizer,
        ILogger<IdentityTokenAuthorizationMiddleware> logger,
        ILogPool logPool)
    {
        private const string Module = "Gateway";

        private const string Layer = "Middleware";

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<IdentityTokenAuthorizationMiddleware> _logger = logger;

        private readonly RequestDelegate _next = next;

        private readonly IApiPermissionAuthorizer _permissionAuthorizer = permissionAuthorizer;

        private readonly IIdentityTokenAuthorizationService _tokenAuthorizationService = tokenAuthorizationService;

        public async Task InvokeAsync(HttpContext context)
        {
            if (PublicEndpointPolicy.IsPublic(context.Request.Method, context.Request.Path))
            {
                await _next(context);
                return;
            }

            var accessToken = GetAccessToken(context);
            if (!await ValidateAccessTokenAsync(context, accessToken))
            {
                return;
            }

            var claims = AccessTokenClaims.Read(accessToken);
            if (!TryEstablishGatewayIdentity(context, claims, out var accountId))
            {
                await RejectAsync(context, StatusCodes.Status401Unauthorized,
                    "Authenticated account identity could not be established.");
                return;
            }

            var request = new AuthorizationRequestContext(context, claims, accountId);
            var decision = await _permissionAuthorizer.AuthorizeAsync(request);
            if (!decision.IsAllowed)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    decision.Message ?? "Request rejected by a module permission rule.");
                await RejectAsync(context, decision.StatusCode, decision.Message ?? "Request is forbidden.");
                return;
            }

            await _next(context);
        }

        private async Task<bool> ValidateAccessTokenAsync(HttpContext context, string accessToken)
        {
            if (string.IsNullOrWhiteSpace(accessToken))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Request rejected because a bearer access token is missing.");
                await RejectAsync(context, StatusCodes.Status401Unauthorized,
                    "Bearer access token is required.");
                return false;
            }

            var statusCode = await _tokenAuthorizationService.AuthorizeAsync(accessToken,
                context.RequestAborted);
            if (statusCode == HttpStatusCode.NoContent)
            {
                return true;
            }

            if (statusCode is null)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Request rejected because the identity module could not be reached.");
                await RejectAsync(context, StatusCodes.Status503ServiceUnavailable,
                    "Identity module is unavailable.");
                return false;
            }

            if (statusCode == HttpStatusCode.Forbidden)
            {
                _logger.LogLayerError(_logPool, Module, Layer,
                    new InvalidOperationException("Identity rejected the Gateway API key."),
                    "Request rejected because Gateway and Identity internal API keys do not match.");
                await RejectAsync(context, StatusCodes.Status503ServiceUnavailable,
                    "Gateway and Identity internal API keys do not match.");
                return false;
            }

            _logger.LogLayerWarning(_logPool, Module, Layer,
                $"Request rejected because the access token is invalid. Identity module returned {statusCode}.");
            await RejectAsync(context, StatusCodes.Status401Unauthorized, "Access token is invalid.");
            return false;
        }

        private static bool TryEstablishGatewayIdentity(HttpContext context, AccessTokenClaims claims,
            out Guid accountId)
        {
            var gatewayApiKey = context.RequestServices
                .GetRequiredService<IConfiguration>()["INTERNAL_GATEWAY_API_KEY"];
            if (!Guid.TryParse(claims.AccountId, out accountId)
                || string.IsNullOrWhiteSpace(gatewayApiKey))
            {
                accountId = Guid.Empty;
                return false;
            }

            context.Request.Headers["X-Authenticated-Account-Id"] = accountId.ToString("D");
            context.Request.Headers["X-Internal-Gateway-Key"] = gatewayApiKey;
            return true;
        }

        private static string GetAccessToken(HttpContext context)
        {
            var authorizationHeader = context.Request.Headers.Authorization.ToString();
            return authorizationHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
                ? authorizationHeader["Bearer ".Length..].Trim()
                : context.Request.Query["access_token"].ToString().Trim();
        }

        private static async Task RejectAsync(HttpContext context, int statusCode, string message)
        {
            context.Response.StatusCode = statusCode;
            await context.Response.WriteAsJsonAsync(new { error = message }, context.RequestAborted);
        }
    }
}
