using Identity.Interfaces.IApplication;
using Identity.Infrastructure.Authorization;
using Identity.Models.Permission;
using Identity.Models.Role;
using Identity.Presentation.Record.Authorization;
using Identity.Presentation.Security;
using Microsoft.AspNetCore.Mvc;
using Shared.Logging;
using Shared.ModelHelper;
using Shared.Presentation.Controller;

namespace Identity.Presentation.Controller
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthorizationController(
        IAuthorizationApplication authorizationApplication,
        IConfiguration configuration,
        AuthorizationCodeSet authorizationCodeSet,
        ILogger<AuthorizationController> logger,
        ILogPool logPool) : CustomControllerBase(logger, logPool, "Identity", "Presentation/Controller")
    {
        private readonly IAuthorizationApplication _authorizationApplication = authorizationApplication;

        private readonly IConfiguration _configuration = configuration;

        private readonly AuthorizationCodeSet _authorizationCodeSet = authorizationCodeSet;

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<AuthorizationController> _logger = logger;
        

        #region GET

        [RequireHttps]
        [HttpGet("roles")]
        public async Task<IActionResult> GetRolesAsync(CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Role list request received.");
            try
            {
                var roles = await _authorizationApplication.GetAllRolesWithPermissionsAsync(cancellationToken);
                if (roles.Count == 0)
                {
                    return NotFound("No roles found.");
                }
                return Ok(roles);
            }
            catch (OperationCanceledException ex)
            {
                _logger.LogLayerDebug(_logPool, Module, Layer, "Role list request was canceled.");
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("roles/{roleCode}")]
        public async Task<IActionResult> GetRoleAsync(
            [FromRoute] string roleCode,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Role lookup request received.");
            if (!_authorizationCodeSet.ContainsRole(roleCode))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Role lookup request rejected because role code is invalid.");
                return BadRequest("Role code is invalid.");
            }

            try
            {
                var role = await _authorizationApplication.GetRoleWithPermissionsAsync(roleCode, cancellationToken);
                return Ok(role);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Role lookup request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("permissions")]
        public async Task<IActionResult> GetPermissionsAsync(CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Permission list request received.");
            try
            {
                var permissions = await _authorizationApplication.GetAllPermissionsAsync(cancellationToken);
                if (!permissions.Any())
                {
                    return NotFound("No permissions found.");
                }
                return Ok(permissions);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Permission list request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpGet("permissions/{permissionCode}")]
        public async Task<IActionResult> GetPermissionAsync(
            [FromRoute] string permissionCode,
            CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Permission lookup request received.");
            if (!_authorizationCodeSet.ContainsPermission(permissionCode))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer, "Permission lookup request rejected because permission code is invalid.");
                return BadRequest("Permission code is invalid.");
            }

            try
            {
                var permission = await _authorizationApplication.GetPermissionByCodeAsync(permissionCode, cancellationToken);
                return Ok(permission);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Permission lookup request failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region POST

        [RequireHttps]
        [HttpPost("roles")]
        public async Task<IActionResult> AddRoleAsync(
            [FromBody] RoleChangeRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_ROLE_CREATE"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            if (!TryCreateRole(request, out var role, out var error))
            {
                return BadRequest(error);
            }

            try
            {
                var result = await _authorizationApplication.AddRoleAsync(role, request.PermissionIds, cancellationToken);
                return result == 0 ? BadRequest("Could not add role.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization operation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPost("accounts/{accountId:guid}/roles")]
        public async Task<IActionResult> AddAccountRolesAsync(
            [FromRoute] Guid accountId,
            [FromBody] IdListRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_ROLE_ASSIGN"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            if (!IsValidAssociationRequest(accountId, request.Ids))
            {
                return BadRequest("Account id and at least one valid role id are required.");
            }

            try
            {
                var result = await _authorizationApplication.AddAccountRolesAsync(
                    accountId, request.Ids, cancellationToken);
                return result == 0 ? BadRequest("Could not add account roles.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization operation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPost("permissions")]
        public async Task<IActionResult> AddPermissionAsync(
            [FromBody] PermissionChangeRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_PERMISSION_CREATE"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            if (!TryCreatePermission(request, out var permission, out var error))
            {
                return BadRequest(error);
            }

            try
            {
                var result = await _authorizationApplication.AddPermissionAsync(permission, cancellationToken);
                return result == 0 ? BadRequest("Could not add permission.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization operation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPost("accounts/{accountId:guid}/permissions")]
        public async Task<IActionResult> AddAccountPermissionsAsync(
            [FromRoute] Guid accountId,
            [FromBody] IdListRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_PERMISSION_ASSIGN"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            if (!IsValidAssociationRequest(accountId, request.Ids))
            {
                return BadRequest("Account id and at least one valid permission id are required.");
            }

            try
            {
                var result = await _authorizationApplication.AddAccountAdditionalPermissionsAsync(
                    accountId, request.Ids, cancellationToken);
                return result == 0 ? BadRequest("Could not add account permissions.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization operation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region PUT

        [RequireHttps]
        [HttpPut("roles/{roleId:guid}")]
        public async Task<IActionResult> UpdateRoleAsync(
            [FromRoute] Guid roleId,
            [FromBody] RoleChangeRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_ROLE_UPDATE"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }
            if (!IsValidId(roleId))
            {
                return BadRequest("Role id is required.");
            }
            if (string.IsNullOrWhiteSpace(request.Name)
                || request.Name.Length > 150
                || request.Description?.Length > 300
                || request.PermissionIds.Any(id => id == Guid.Empty))
            {
                return BadRequest("Role name, description, or permission ids are invalid.");
            }

            var role = new RoleModel(roleId, request.Description, request.IsActive);
            role.SetRoleName(request.Name);
            try
            {
                var result = await _authorizationApplication.UpdateRoleAsync(role, request.PermissionIds, cancellationToken);
                return Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization operation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPut("accounts/{accountId:guid}/roles")]
        public async Task<IActionResult> UpdateAccountRolesAsync(
            [FromRoute] Guid accountId,
            [FromBody] IdListRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_ROLE_ASSIGN"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            if (!IsValidAssociationRequest(accountId, request.Ids))
            {
                return BadRequest("Account id and at least one valid role id are required.");
            }

            try
            {
                var result = await _authorizationApplication.UpdateAccountRolesAsync(
                    accountId, request.Ids, cancellationToken);
                return result == 0 ? BadRequest("Could not update account roles.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization operation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPut("permissions/{permissionId:guid}")]
        public async Task<IActionResult> UpdatePermissionAsync(
            [FromRoute] Guid permissionId,
            [FromBody] PermissionChangeRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_PERMISSION_UPDATE"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }
            if (!IsValidId(permissionId))
            {
                return BadRequest("Permission id is required.");
            }
            if (!TryCreatePermission(request, out _, out var error))
            {
                return BadRequest(error);
            }

            var permission = new PermissionModel(permissionId, request.Description, request.IsActive);
            permission.SetPermissionName(request.Name);
            try
            {
                var result = await _authorizationApplication.UpdatePermissionAsync(permission, cancellationToken);
                return result == 0 ? BadRequest("Could not update permission.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization operation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpPut("accounts/{accountId:guid}/permissions")]
        public async Task<IActionResult> UpdateAccountPermissionsAsync(
            [FromRoute] Guid accountId,
            [FromBody] IdListRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_PERMISSION_ASSIGN"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }

            if (!IsValidId(accountId) || request.Ids.Any(id => id == Guid.Empty))
            {
                return BadRequest("Account id and valid permission ids are required.");
            }

            try
            {
                var result = await _authorizationApplication.UpdateAccountAdditionalPermissionsAsync(
                    accountId, request.Ids, cancellationToken);
                return result == 0 ? BadRequest("Could not update account permissions.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization operation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region DELETE

        [RequireHttps]
        [HttpDelete("roles/{roleId:guid}")]
        public async Task<IActionResult> DeactivateRoleAsync(
            [FromRoute] Guid roleId,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_ROLE_REVOKE"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }
            if (!IsValidId(roleId))
            {
                return BadRequest("Role id is required.");
            }

            try
            {
                var result = await _authorizationApplication.DeactivateRoleAsync(roleId, cancellationToken);
                return result == 0 ? NotFound("Role was not found or was already inactive.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Role deactivation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        [RequireHttps]
        [HttpDelete("permissions/{permissionId:guid}")]
        public async Task<IActionResult> DeactivatePermissionAsync(
            [FromRoute] Guid permissionId,
            CancellationToken cancellationToken = default)
        {
            if (!HasPermission("IDENTITY_PERMISSION_REVOKE"))
            {
                return StatusCode(StatusCodes.Status403Forbidden);
            }
            if (!IsValidId(permissionId))
            {
                return BadRequest("Permission id is required.");
            }

            try
            {
                var result = await _authorizationApplication.DeactivatePermissionAsync(permissionId, cancellationToken);
                return result == 0 ? NotFound("Permission was not found or was already inactive.") : Ok(result);
            }
            catch (OperationCanceledException ex)
            {
                return ApiExceptionResponse.FromException(ex);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Permission deactivation failed.");
                return ApiExceptionResponse.FromException(ex);
            }
        }

        #endregion

        #region PRIVATE

        private bool HasPermission(string permissionCode)
        {
            if (!AuthenticatedGatewayRequest.TryGetIdentity(Request, _configuration, out _, out var roles, out var permissions))
            {
                return false;
            }

            var isIdentityAdministrationPermission = permissionCode.StartsWith("IDENTITY_ROLE_", StringComparison.OrdinalIgnoreCase)
                                                     || permissionCode.StartsWith("IDENTITY_PERMISSION_", StringComparison.OrdinalIgnoreCase);
            // Preserve a recovery path if an Identity administration permission is disabled.
            return permissions.Contains(permissionCode)
                   || isIdentityAdministrationPermission && roles.Contains("ADMIN");
        }
        
        private static bool IsValidId(Guid id)
        {
            return id != Guid.Empty;
        }

        private static bool IsValidAssociationRequest(Guid id, IReadOnlyList<Guid>? ids)
        {
            return ModelFieldGuard.ValidateIds(id, ids);
        }

        private static bool TryCreateRole(
            RoleChangeRequest request,
            out RoleModel role,
            out string error)
        {
            role = null!;
            error = string.Empty;
            if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Length > 150)
            {
                error = "Role name is required and must not exceed 150 characters.";
                return false;
            }

            if (request.Description?.Length > 300)
            {
                error = "Role description must not exceed 300 characters.";
                return false;
            }

            if (request.PermissionIds.Any(id => id == Guid.Empty))
            {
                error = "Permission ids must be valid.";
                return false;
            }

            role = new RoleModel(Guid.NewGuid(), request.Description, request.IsActive);
            role.SetRoleName(request.Name);
            return true;
        }

        private static bool TryCreatePermission(
            PermissionChangeRequest request,
            out PermissionModel permission,
            out string error)
        {
            permission = null!;
            error = string.Empty;
            if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Length > 150)
            {
                error = "Permission name is required and must not exceed 150 characters.";
                return false;
            }

            if (request.Description?.Length > 300)
            {
                error = "Permission description must not exceed 300 characters.";
                return false;
            }

            permission = new PermissionModel(Guid.NewGuid(), request.Description, request.IsActive);
            permission.SetPermissionName(request.Name);
            return true;
        }

        #endregion
    }
}
