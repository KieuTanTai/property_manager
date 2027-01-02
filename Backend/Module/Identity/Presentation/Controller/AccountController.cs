using Identity.Infrastructure.Authorization;
using Identity.Interfaces;
using Identity.Interfaces.IApplication;
using Identity.Models.Account;
using Identity.Presentation.Record.Account;
using Microsoft.AspNetCore.Mvc;
using Shared.Interfaces;
using Shared.Logging;
using Shared.Persistence.Record.Auth;
using Shared.Presentation.Controller;

namespace Identity.Presentation.Controller
{
    [ApiController]
    [Route("api/[controller]")]
    public class AccountController(
        IAccountApplication accountApplication,
        IIdentityHelper<AccountModel> helper,
        IMappingHelper apiHelper,
        AuthorizationCodeSet authorizationCodeSet,
        ILogger<AccountController> logger,
        ILogPool logPool) : CustomControllerBase(logger, logPool, "Identity", "Presentation/Controller")
    {
        private static readonly string SessionInstanceId = Guid.NewGuid().ToString("N");

        private readonly IAccountApplication _accountApplication = accountApplication;

        private readonly IMappingHelper _apiHelper = apiHelper;

        private readonly AuthorizationCodeSet _authorizationCodeSet = authorizationCodeSet;

        private readonly IIdentityHelper<AccountModel> _helper = helper;

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<AccountController> _logger = logger;

        #region PRIVATE

        private bool IsValidCredentials(string email, string password)
        {
            return _helper.IsEmailValid(email) && _helper.IsPasswordValid(password);
        }

        private bool IsValidPasswordChange(RecordUpdateAccountPasswordRequest request)
        {
            return _helper.IsEmailValid(request.Email)
                   && (string.IsNullOrWhiteSpace(request.OldPassword) || _helper.IsPasswordValid(request.OldPassword))
                   && _helper.IsPasswordValid(request.NewPassword)
                   && !string.Equals(request.OldPassword, request.NewPassword, StringComparison.Ordinal);
        }

        private bool IsValidAccountModel(AccountModel account, bool requireId)
        {
            return (!requireId || account.AccountId != Guid.Empty)
                   && _helper.IsEmailValid(account.AccountEmail)
                   && (!string.IsNullOrWhiteSpace(account.AccountPassword) && account.AccountPassword.Length <= 255 || !string.IsNullOrWhiteSpace(account.AccountGoogleId));
        }

        private bool AreValidAccountsForUpdate(IReadOnlyCollection<AccountModel>? accounts)
        {
            return accounts is { Count: > 0 } && accounts.All(account => IsValidAccountModel(account, true));
        }

        #endregion

        #region GET

        [HttpGet("~/internal/accounts/{accountId:guid}/email")]
        public async Task<IActionResult> GetAccountEmailForInternalServiceAsync(
            [FromRoute] Guid accountId, CancellationToken cancellationToken = default)
        {
            if (!HasValidGatewayKey())
            {
                return Unauthorized();
            }

            var account = await _accountApplication.GetAccountByIdAsync(accountId, cancellationToken);
            return account is null ? NotFound() : Ok(new { email = account.AccountEmail });
        }

        [RequireHttps]
        [HttpGet("analytics")]
        public async Task<IActionResult> GetAnalyticsAccountAsync([FromQuery] Guid? cursor, [FromQuery] int pageSize = 5, [FromQuery] bool isGetProfile = true, CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_READ_LIST"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Account analytics request received.");

            if (pageSize <= 0)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account analytics request rejected because page size is invalid.");
                return BadRequest("Page size must be greater than 0.");
            }

            try
            {
                var result = await _accountApplication.GetApplyPagingAsync(cursor, pageSize, isGetProfile, cancellationToken);

                if (result.Items.Count == 0)
                {
                    return NotFound("No accounts found.");
                }
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Account analytics request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Account analytics request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("role")]
        public async Task<IActionResult> GetAllAccountsByRoleCodeAsync(
            [FromQuery] string roleCode,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Get all accounts by role code request received.");
            if (!_authorizationCodeSet.ContainsRole(roleCode))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account role lookup request rejected because role code is invalid.");
                return BadRequest("Role code is invalid.");
            }

            try
            {
                var result = await _accountApplication.GetAllAccountsByRoleCodeAsync(roleCode, cancellationToken);
                if (result.Count == 0)
                {
                    return NotFound("No accounts found.");
                }

                var accounts = result.Select(account => new RecordAccountProfileOption(
                    account.AccountId,
                    account.AccountEmail,
                    account.UserProfile is null ? null : _apiHelper.MappingProfileResult(account.UserProfile)));
                return Ok(accounts);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Get all accounts by role code request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Get all accounts by role code request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("permission")]
        public async Task<IActionResult> GetAllAccountsByPermissionCodeAsync(
            [FromQuery] string permissionCode,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Get all accounts by permission code request received.");
            if (!_authorizationCodeSet.ContainsPermission(permissionCode))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account permission lookup request rejected because permission code is invalid.");
                return BadRequest("Permission code is invalid.");
            }

            try
            {
                var result = await _accountApplication.GetAllAccountsByPermissionCodeAsync(permissionCode, cancellationToken);
                if (result.Count == 0)
                {
                    return NotFound("No accounts found.");
                }

                var accounts = result.Select(account => new RecordAccountProfileOption(
                    account.AccountId,
                    account.AccountEmail,
                    account.UserProfile is null ? null : _apiHelper.MappingProfileResult(account.UserProfile)));
                return Ok(accounts);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Get all accounts by permission code request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Get all accounts by permission code request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("status")]
        public async Task<IActionResult> GetAccountsByStatusAsync(
            [FromQuery] bool isActive,
            [FromQuery] Guid? cursor,
            [FromQuery] int pageSize = 5,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_READ_LIST"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            _logger.LogLayerDebug(_logPool, Module, Layer, "Account status list request received.");
            if (pageSize <= 0)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account status request rejected because page size is invalid.");
                return BadRequest("Page size must be greater than 0.");
            }

            try
            {
                var result = await _accountApplication.GetApplyPagingByStatusAsync(
                    cursor, pageSize, isActive, cancellationToken);
                return result.Items.Count == 0 ? NotFound("No accounts found.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Account status request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Account status list request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("email")]
        public async Task<IActionResult> GetAccountByEmailAsync(
            [FromQuery] string email,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Account lookup request received.");
            if (!_helper.IsEmailValid(email))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account lookup request rejected because email format is invalid.");
                return BadRequest("A valid email is required.");
            }

            try
            {
                var result = await _accountApplication.GetAccountByEmailAsync(email, cancellationToken);
                return result is null ? NotFound("Account not found.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Account lookup request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Account lookup request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region POST

        [RequireHttps]
        [HttpPost("register")]
        public async Task<ActionResult<RecordAuthResponse>> RegisterAsync([FromBody] RecordAuthRequest requestDto, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerInformation(_logPool, Module, Layer, "Account registration request received.");
            if (!IsValidCredentials(requestDto.Email, requestDto.Password))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account registration request rejected because email or password is invalid.");
                return BadRequest("A valid email and password are required.");
            }

            try
            {
                var result = await _accountApplication.RegisterAsync(requestDto.Email, requestDto.Password, cancellationToken);
                var response = _apiHelper.MappingAuthResult(result);
                return Ok(response);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Account registration request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Account registration request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPost("login")]
        public async Task<IActionResult> LoginAsync([FromBody] RecordAuthRequest requestDto, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerInformation(_logPool, Module, Layer, "Account login request received.");
            if (!IsValidCredentials(requestDto.Email, requestDto.Password))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account login request rejected because email or password is invalid.");
                return BadRequest("A valid email and password are required.");
            }

            try
            {
                var response = await _accountApplication.LoginAsync(requestDto.Email, requestDto.Password, cancellationToken);
                return Ok(response);
            }
            catch (InvalidOperationException)
            {
                // Login rejects invalid credentials and inactive accounts. These are
                // authentication failures, not conflicts with a persisted resource state.
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Account login was rejected because the credentials were invalid or the account was inactive.");
                return Unauthorized("Invalid email or password, or the account is inactive.");
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Account login request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Account login request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPost("login/google")]
        public async Task<IActionResult> LoginWithGoogleAsync([FromBody] RecordGoogleLoginRequest requestDto, CancellationToken cancellationToken = default)
        {
            try
            {
                _logger.LogLayerInformation(_logPool, Module, Layer, "Google account login request received.");

                var response = await _accountApplication.LoginWithGoogleAsync(requestDto.Credential, cancellationToken);
                return Ok(response);
            }
            catch (UnauthorizedAccessException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (OperationCanceledException)
            {
                return BadRequest("Google login request was canceled.");
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Google account login request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [HttpGet("session-instance")]
        public IActionResult GetSessionInstance()
        {
            Response.Headers.CacheControl = "no-store";
            return Ok(new { sessionInstanceId = SessionInstanceId });
        }

        [RequireHttps]
        [HttpPut("password/change")]
        public async Task<IActionResult> ChangePasswordAsync([FromBody] RecordUpdateAccountPasswordRequest requestDto, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerInformation(_logPool, Module, Layer, "Account password change request received.");

            if (!TryGetAuthenticatedAccountId(out var authenticatedAccountId))
            {
                return Unauthorized("Authenticated account identity could not be established.");
            }

            if (!IsValidPasswordChange(requestDto))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Password change request rejected because credentials are invalid.");
                return BadRequest("Email and passwords must be valid, and the new password must differ from the old password.");
            }

            try
            {
                var account = await _accountApplication.GetAccountByEmailAsync(requestDto.Email, cancellationToken);
                if (account?.AccountId != authenticatedAccountId)
                {
                    return StatusCode(StatusCodes.Status403Forbidden);
                }

                var result = await _accountApplication.ChangePasswordAsync(requestDto.Email, requestDto.OldPassword, requestDto.NewPassword, cancellationToken);
                if (result == 0)
                {
                    return BadRequest("Could not change password.");
                }
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Password change request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPut("active")]
        public async Task<IActionResult> ActiveAccountByAdminAsync([FromBody] string email, CancellationToken cancellationToken = default)
        {
            if (!_helper.IsEmailValid(email))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account activation request rejected because the account identifier is invalid.");
                return BadRequest("A valid email is required.");
            }
            try
            {
                var result = await _accountApplication.ActiveAccountByAdminAsync(email, cancellationToken);
                if (result == 0)
                {
                    return BadRequest("Could not active account.");
                }
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Account activation request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPut("update-range")]
        public async Task<IActionResult> UpdateAccountsRangeAsync([FromBody] List<AccountModel> accounts, CancellationToken cancellationToken = default)
        {
            if (!AreValidAccountsForUpdate(accounts))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account update range request rejected by input validation.");
                return BadRequest("Account updates must contain valid account identifiers, emails, and passwords.");
            }

            try
            {
                var result = await _accountApplication.UpdateRange(accounts, cancellationToken);
                if (result == 0)
                {
                    return BadRequest("Could not update accounts.");
                }
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Account update range request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region DELETE

        [RequireHttps]
        [HttpDelete("delete")]
        public async Task<IActionResult> InactiveAccountAsync([FromBody] RecordInactiveAccountRequest requestDto, CancellationToken cancellationToken = default)
        {
            if (!IsValidCredentials(requestDto.Email, requestDto.Password) || !string.Equals(requestDto.Password, requestDto.ConfirmPassword, StringComparison.Ordinal))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Account deactivation request rejected by input validation.");
                return BadRequest("A valid email and matching passwords are required.");
            }

            try
            {
                var result = await _accountApplication.InactiveAccountAsync(requestDto.Email, requestDto.Password, cancellationToken);
                if (result == 0)
                {
                    return BadRequest("Could not inactive account.");
                }
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Account deactivation request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpDelete("delete/{accountId}")]
        public async Task<IActionResult> InactiveAccountByAdminAsync([FromRoute] string accountId, CancellationToken cancellationToken = default)
        {
            if (!Guid.TryParse(accountId, out var parsedAccountId) || parsedAccountId == Guid.Empty)
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Admin account deactivation request rejected because the account identifier is invalid.");
                return BadRequest("A valid account id is required.");
            }

            try
            {
                var result = await _accountApplication.InactiveAccountByAdminAsync(parsedAccountId, cancellationToken);
                if (result == 0)
                {
                    return BadRequest("Could not inactive account.");
                }
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Admin account deactivation request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion
    }
}
