using Identity.Interfaces.Credentials;
using Microsoft.AspNetCore.Mvc;
using Shared.Logging;
using Shared.Persistence.Record.Auth;
using Shared.Presentation.Controller;

namespace Identity.Presentation.Controller
{
    [ApiController]
    [Route("internal/auth/authorize")]
    public sealed class InternalTokenAuthorizationController(
        IJwtAccessTokenValidator tokenValidator,
        IConfiguration configuration,
        ILogger<InternalTokenAuthorizationController> logger,
        ILogPool logPool) : CustomControllerBase(logger, logPool, "Identity", "Presentation/Controller")
    {
        private const string GatewayKeyHeader = "X-Internal-Gateway-Key";

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<InternalTokenAuthorizationController> _logger = logger;

        [HttpPost]
        public IActionResult AuthorizeToken([FromBody] RecordInternalTokenAuthorizationRequest request)
        {
            if (!HasValidGatewayKey())
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Internal token authorization rejected because the Gateway API key did not match.");
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            if (tokenValidator.IsValid(request.AccessToken))
            {
                return NoContent();
            }
            _logger.LogLayerWarning(_logPool, Module, Layer,
                "Internal token authorization rejected an invalid or expired access token.");
            return Unauthorized();
        }

    }
}