using Contract.Interfaces.IApplication;
using Contract.Models.Contract;
using Contract.Presentation.Record.Contract;
using Contract.Utils.Enum;
using Microsoft.AspNetCore.Mvc;
using Shared.Logging;
using Shared.Presentation.Controller;

namespace Contract.Presentation.Controller
{
    [ApiController]
    [Route("api/[controller]")]
    public class ContractController(
        IContractApplication contractApplication,
        ILogger<ContractController> logger,
        ILogPool logPool) : CustomControllerBase(logger, logPool, "Contract", "Presentation/Controller")
    {
        private readonly IContractApplication _contractApplication = contractApplication;

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<ContractController> _logger = logger;

        #region PRIVATE

        private static string? ValidateContractRequest(Guid accountId, decimal deposit, decimal rentalPrice,
            DateTime premiseReturnDate)
        {
            if (accountId == Guid.Empty)
            {
                return "Contract account id is required.";
            }
            if (deposit <= 0)
            {
                return "Contract deposit must be greater than 0.";
            }
            if (rentalPrice <= 0)
            {
                return "Contract rental price must be greater than 0.";
            }
            return premiseReturnDate <= DateTime.Now ? "Contract premise return date must be in the future." : null;
        }

        #endregion

        #region POST

        [RequireHttps]
        [HttpPost]
        public async Task<IActionResult> AddContractAsync(
            [FromBody] RecordContractRequest request,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Contract creation request received.");
            var validationError = ValidateContractRequest(request.AccountId, request.Deposit,
                request.RentalPrice, request.PremiseReturnDate);
            if (validationError is not null)
            {
                return BadRequest(validationError);
            }

            try
            {
                var contract = new ContractModel(request.AccountId, request.Deposit,
                    request.RentalPrice, request.PremiseReturnDate);
                var result = await _contractApplication.AddContractAsync(
                    contract, request.RegulationIds, request.PremiseIds, cancellationToken);
                _logger.LogLayerInformation(_logPool, Module, Layer,
                    $"Contract created: {result.ContractId}.");
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer,
                    "Contract creation request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex,
                    "Contract creation request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region DELETE

        [RequireHttps]
        [HttpDelete("{contractId:guid}")]
        public async Task<IActionResult> TerminateContractAsync(
            [FromRoute] Guid contractId,
            [FromQuery] DateTime terminationDate,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer,
                $"Contract termination request received for {contractId}.");
            if (contractId == Guid.Empty)
            {
                return BadRequest("Contract id is required.");
            }
            if (terminationDate < DateTime.UtcNow)
            {
                return BadRequest("Termination date cannot be in the past.");
            }

            try
            {
                var result = await _contractApplication.TerminateContractAsync(
                    contractId, terminationDate, cancellationToken);
                _logger.LogLayerInformation(_logPool, Module, Layer,
                    $"Contract terminated: {contractId}.");
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer,
                    "Contract termination request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (ArgumentException ex)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Contract termination request was rejected.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex,
                    "Contract termination request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region PUT

        [RequireHttps]
        [HttpPost("{contractId:guid}/customer-pending-action")]
        public async Task<IActionResult> HandleCustomerPendingContractActionAsync(
            [FromRoute] Guid contractId,
            [FromBody] CustomerPendingContractActionRequest request,
            [FromHeader(Name = "X-Authenticated-Account-Id")] Guid accountId,
            [FromHeader(Name = "X-Internal-Gateway-Key")] string? gatewayKey,
            [FromServices] IConfiguration configuration,
            CancellationToken cancellationToken = default)
        {
            var expectedKey = configuration["INTERNAL_GATEWAY_API_KEY"];
            if (string.IsNullOrWhiteSpace(expectedKey)
                || !string.Equals(expectedKey, gatewayKey, StringComparison.Ordinal))
            {
                return Unauthorized();
            }
            if (contractId == Guid.Empty || accountId == Guid.Empty)
            {
                return BadRequest("Contract and account ids are required.");
            }
            if (request.Action is not ("Sign" or "Cancel"))
            {
                return BadRequest("Action must be Sign or Cancel.");
            }

            try
            {
                return Ok(await _contractApplication.HandleCustomerPendingContractActionAsync(
                    contractId, accountId, request.Action, cancellationToken));
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex,
                    "Customer pending signature action failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPut("{contractId:guid}")]
        public async Task<IActionResult> UpdateContractAsync(
            [FromRoute] Guid contractId,
            [FromBody] RecordContractUpdateRequest request,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer,
                $"Contract update request received for {contractId}.");
            if (contractId == Guid.Empty)
            {
                return BadRequest("Contract id is required.");
            }
            var validationError = ValidateContractRequest(request.AccountId, request.Deposit,
                request.RentalPrice, request.PremiseReturnDate);
            if (validationError is not null)
            {
                return BadRequest(validationError);
            }
            if (!Enum.IsDefined(request.Status))
            {
                return BadRequest("Contract status is invalid.");
            }

            try
            {
                var contract = new ContractModel(contractId, request.AccountId,
                    request.Deposit, request.RentalPrice, request.PremiseReturnDate,
                    request.Status, request.TerminationDate);
                var result = await _contractApplication.UpdateContractAsync(
                    contract, request.RegulationIds, cancellationToken);
                _logger.LogLayerInformation(_logPool, Module, Layer,
                    $"Contract updated: {result.ContractId}.");
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer,
                    "Contract update request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (ArgumentException ex)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Contract update request was rejected.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex,
                    "Contract update request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region GET

        [RequireHttps]
        [HttpGet]
        public async Task<IActionResult> GetContractsAsync(
            [FromQuery] Guid? cursor,
            [FromQuery] int pageSize = 20,
            [FromQuery] bool isGetViolations = false,
            [FromQuery] bool isGetInvoices = false,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Contract list request received.");
            if (pageSize <= 0)
            {
                return BadRequest("Page size must be greater than 0.");
            }

            try
            {
                var result = await _contractApplication.GetApplyPagingAsync(
                    cursor, pageSize, isGetViolations, isGetInvoices, cancellationToken);
                _logger.LogLayerInformation(_logPool, Module, Layer,
                    $"Contract list request completed: {result.Items.Count} records.");
                return result.Items.Count == 0 ? NotFound("No contracts found.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Contract list request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Contract list request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("{contractId:guid}")]
        public async Task<IActionResult> GetContractByIdAsync(
            [FromRoute] Guid contractId,
            [FromQuery] bool isGetViolations = false,
            [FromQuery] bool isGetInvoices = false,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer,
                $"Contract lookup request received for {contractId}.");
            if (contractId == Guid.Empty)
            {
                return BadRequest("Contract id is required.");
            }

            try
            {
                var result = await _contractApplication.GetByContractIdAsync(
                    contractId, isGetViolations, isGetInvoices, cancellationToken);
                if (result is null)
                {
                    _logger.LogLayerWarning(_logPool, Module, Layer,
                        $"Contract {contractId} was not found.");
                    return NotFound("Contract not found.");
                }
                _logger.LogLayerInformation(_logPool, Module, Layer,
                    $"Contract loaded: {result.ContractId}.");
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Contract lookup request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Contract lookup request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("status/{status}")]
        public async Task<IActionResult> GetContractsByStatusAsync(
            [FromRoute] EContractStatus status,
            [FromQuery] Guid? cursor,
            [FromQuery] int pageSize = 20,
            [FromQuery] bool isGetViolations = false,
            [FromQuery] bool isGetInvoices = false,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer,
                $"Contract status request received for {status}.");
            if (!Enum.IsDefined(status))
            {
                return BadRequest("Contract status is invalid.");
            }
            if (pageSize <= 0)
            {
                return BadRequest("Page size must be greater than 0.");
            }

            try
            {
                var result = await _contractApplication.GetApplyPagingByContractStatusAsync(
                    cursor, pageSize, status, isGetViolations, isGetInvoices, cancellationToken);
                _logger.LogLayerInformation(_logPool, Module, Layer,
                    $"Contract status request completed: {result.Items.Count} records.");
                return result.Items.Count == 0 ? NotFound("No contracts found.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer,
                    "Contract status request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex,
                    "Contract status request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion
    }
}