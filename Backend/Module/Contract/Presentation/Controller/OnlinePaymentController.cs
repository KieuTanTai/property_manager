using Contract.Interfaces.IApplication;
using Microsoft.AspNetCore.Mvc;
using Shared.Logging;
using Shared.Presentation.Controller;

namespace Contract.Presentation.Controller
{
    [ApiController]
    [Route("api/invoice/online-payment")]
    public sealed class OnlinePaymentController(
        IOnlinePaymentApplication application,
        IConfiguration configuration,
        ILogger<OnlinePaymentController> logger,
        ILogPool logPool) : CustomControllerBase(logger, logPool, "Contract", "Presentation/Controller")
    {
        private readonly string _frontendBaseUrl = (configuration["Frontend:BaseUrl"] ?? "https://localhost:8443").TrimEnd('/');

        private readonly string? _internalGatewayApiKey = configuration["INTERNAL_GATEWAY_API_KEY"]
                                                            ?? configuration["InternalApi:Key"];

        private readonly ILogPool _logPool = logPool;

        [HttpPost("{invoiceId:guid}/create")]
        public async Task<IActionResult> CreatePaymentAsync([FromRoute] Guid invoiceId,
            CancellationToken cancellationToken = default)
        {
            if (!IsTrustedGatewayRequest())
            {
                return Unauthorized("A valid internal gateway key is required.");
            }
            if (!Guid.TryParse(Request.Headers["X-Authenticated-Account-Id"], out var accountId))
            {
                return Unauthorized("Authenticated account is required to pay an invoice.");
            }

            try
            {
                var paymentUrl = await application.CreatePaymentUrlAsync(invoiceId,
                    accountId,
                    HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1",
                    cancellationToken);
                return Ok(new { InvoiceId = invoiceId, PaymentUrl = paymentUrl });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(ex.Message);
            }
            catch (ArgumentException ex)
            {
                return BadRequest(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return Conflict(ex.Message);
            }
            catch (Exception ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [HttpGet("return")]
        [HttpGet("/api/invoice/payment-result")]
        public async Task<IActionResult> CompletePaymentAsync(
            [FromQuery(Name = "vnp_TxnRef")] string transactionReference,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(transactionReference))
            {
                return BadRequest("VNPay transaction reference is required.");
            }

            try
            {
                var completed = await application.CompletePaymentFromCallbackAsync(transactionReference,
                    cancellationToken);
                return completed
                    ? Redirect($"{_frontendBaseUrl}/manager?invoicePayment=success&module=invoices&invoiceTab=receipts")
                    : Redirect($"{_frontendBaseUrl}/manager?invoicePayment=pending&txnRef={Uri.EscapeDataString(transactionReference)}&module=invoices&invoiceTab=receipts");
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                logger.LogLayerWarning(_logPool, Module, Layer,
                    $"VNPay returned a failed invoice payment: {ex.Message}");
                return Redirect($"{_frontendBaseUrl}/manager?invoicePayment=failed&module=invoices&invoiceTab=receipts");
            }
            catch (Exception ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [HttpGet("status/{transactionReference}")]
        public async Task<IActionResult> GetPaymentStatusAsync(
            [FromRoute] string transactionReference,
            [FromHeader(Name = "X-Authenticated-Account-Id")] Guid accountId,
            CancellationToken cancellationToken = default)
        {
            if (!IsTrustedGatewayRequest())
            {
                return Unauthorized("A valid internal gateway key is required.");
            }
            if (string.IsNullOrWhiteSpace(transactionReference) || accountId == Guid.Empty)
            {
                return BadRequest("VNPay transaction reference and authenticated account are required.");
            }
            try
            {
                var completed = await application.CompletePaymentForAccountAsync(transactionReference, accountId,
                    cancellationToken);
                return Ok(new { Completed = completed });
            }
            catch (UnauthorizedAccessException)
            {
                return Forbid();
            }
            catch (InvalidOperationException ex)
            {
                return Ok(new
                {
                    Completed = false, Failed = true,
                    ex.Message
                });
            }
            catch (Exception ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
        }

        private bool IsTrustedGatewayRequest()
        {
            var providedKey = Request.Headers["X-Internal-Gateway-Key"].ToString();
            if (!string.IsNullOrWhiteSpace(_internalGatewayApiKey)
                && string.Equals(_internalGatewayApiKey, providedKey, StringComparison.Ordinal))
            {
                return true;
            }

            logger.LogLayerWarning(_logPool, Module, Layer,
                "Online payment endpoint rejected a request without a valid internal gateway key.");
            return false;
        }
    }
}
