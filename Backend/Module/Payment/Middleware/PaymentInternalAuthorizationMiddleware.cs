using Shared.Logging;

namespace Payment.Middleware
{
    public sealed class PaymentInternalAuthorizationMiddleware(
        RequestDelegate next,
        IConfiguration configuration,
        ILogger<PaymentInternalAuthorizationMiddleware> logger,
        ILogPool logPool)
    {
        private const string Module = "Payment";

        private const string Layer = "Middleware";

        private readonly IConfiguration _configuration = configuration;

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<PaymentInternalAuthorizationMiddleware> _logger = logger;

        private readonly RequestDelegate _next = next;

        public async Task InvokeAsync(HttpContext context)
        {
            if (!context.Request.Path.StartsWithSegments("/api/payment", StringComparison.OrdinalIgnoreCase)
                || IsPublicPaymentCallback(context.Request.Path))
            {
                await _next(context);
                return;
            }

            var expectedKey = _configuration["INTERNAL_GATEWAY_API_KEY"]
                              ?? _configuration["InternalApi:Key"];
            var providedKey = context.Request.Headers["X-Internal-Gateway-Key"].ToString();
            if (string.IsNullOrWhiteSpace(expectedKey)
                || !string.Equals(expectedKey, providedKey, StringComparison.Ordinal))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Payment endpoint rejected a request without a valid internal gateway key.");
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await context.Response.WriteAsJsonAsync(
                    new { error = "A valid internal gateway key is required." },
                    context.RequestAborted);
                return;
            }

            await _next(context);
        }

        private static bool IsPublicPaymentCallback(PathString path)
        {
            return path.Equals("/api/payment/ipn", StringComparison.OrdinalIgnoreCase)
                   || path.Equals("/api/payment/return", StringComparison.OrdinalIgnoreCase);
        }
    }
}
