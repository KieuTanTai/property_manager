using System.Security.Cryptography;
using System.Text;
using AI.Infrastructure.Options;
using AI.Interfaces.IApplication;
using AI.Presentation.Records;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace AI.Presentation.Controller
{
    [ApiController]
    [Route("api/internal/premises/cache/invalidate")]
    public sealed class InternalController(
    IChatApplication chatApplication,
    IOptions<InternalApiOptions> internalApiOptions) : ControllerBase
    {
    private readonly IChatApplication _chatApplication = chatApplication;
    private readonly InternalApiOptions _internalApiOptions = internalApiOptions.Value;

        [HttpPost]
        public async Task<IActionResult> InvalidatePremiseCache([FromBody] InvalidatePremiseCacheRequest request,
            CancellationToken cancellationToken)
        {
        var expectedKey = _internalApiOptions.Key;
            var providedKey = Request.Headers["X-Internal-Api-Key"].ToString();
            if (string.IsNullOrWhiteSpace(expectedKey) || !FixedTimeEquals(expectedKey, providedKey))
            {
                return Unauthorized(new { code = "INVALID_INTERNAL_API_KEY", error = "Internal API key is invalid." });
            }

            if (request.PremiseIds is null || request.PremiseIds.Any(string.IsNullOrWhiteSpace))
            {
                return BadRequest(new { code = "INVALID_PREMISE_IDS", error = "premiseIds must be a list of UUID strings." });
            }

        await _chatApplication.InvalidatePremiseCacheAsync(request.PremiseIds, cancellationToken);
            return NoContent();
        }

        private static bool FixedTimeEquals(string expected, string provided)
        {
        var expectedBytes = Encoding.UTF8.GetBytes(expected.Trim());
        var providedBytes = Encoding.UTF8.GetBytes(provided.Trim());
            return expectedBytes.Length == providedBytes.Length
                   && CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes);
        }
    }
}
