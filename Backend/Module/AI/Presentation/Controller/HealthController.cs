using Microsoft.AspNetCore.Mvc;

namespace AI.Presentation.Controller
{
    [ApiController]
    [Route("api/health")]
    public sealed class HealthController : ControllerBase
    {
        [HttpGet]
        public IActionResult GetHealth() => Ok(new
        {
            status = "ok",
            detail = "Backend is running",
            timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() / 1000d
        });
    }
}
