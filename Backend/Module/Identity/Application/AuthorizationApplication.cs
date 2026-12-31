using Identity.Application.Record.Cache;
using Identity.Infrastructure.Authorization;
using Identity.Interfaces.IApplication;
using Identity.Interfaces.IRepository;
using Identity.Models.Account;
using Identity.Models.Permission;
using Identity.Models.Role;
using Microsoft.Extensions.Caching.Memory;
using Shared.Interfaces;
using Shared.Logging;

namespace Identity.Application
{
    internal class AuthorizationApplication(
        IUnitOfWork unitOfWork,
        IBaseAuthorizationRepository<RoleModel, string, Guid> roleRepository,
        IBaseAuthorizationRepository<PermissionModel, string, Guid> permissionRepository,
        IRolePermissionRepository rolePermissionRepository,
        IAccountAdditionalPermissionRepository accountAdditionalPermissionRepository,
        IAccountRoleRepository accountRoleRepository,
        AuthorizationCodeSet authorizationCodeSet,
        IMemoryCache memoryCache,
        ILogger<AuthorizationApplication> logger,
        ILogPool logPool) : IAuthorizationApplication
    {
        private const string Module = "Identity";

        private const string Layer = "Application";

        private const string AccountCacheKeyPrefix = "identity:account:";

        private const string CustomerRoleCode = "customer";

        private readonly IAccountAdditionalPermissionRepository _accountAdditionalPermissionRepository = accountAdditionalPermissionRepository;


        private readonly IAccountRoleRepository _accountRoleRepository = accountRoleRepository;

        private readonly AuthorizationCodeSet _authorizationCodeSet = authorizationCodeSet;

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<AuthorizationApplication> _logger = logger;

        private readonly IMemoryCache _memoryCache = memoryCache;

        private readonly IBaseAuthorizationRepository<PermissionModel, string, Guid> _permissionRepository = permissionRepository;

        private readonly IRolePermissionRepository _rolePermissionRepository = rolePermissionRepository;

        private readonly IBaseAuthorizationRepository<RoleModel, string, Guid> _roleRepository = roleRepository;

        private readonly IUnitOfWork _unitOfWork = unitOfWork;

        #region Private

        private static async Task<(List<TAssociativeModel> ModelsToRemove, List<Guid> IdsToAdd)> UpdateAssociativeTableAsync<TAssociativeModel>(
            Guid id,
            IReadOnlyList<Guid> ids,
            Func<Guid, CancellationToken, Task<IReadOnlyList<TAssociativeModel>>> getExistingAssociativeModelsFunc,
            Func<TAssociativeModel, bool> shouldRemoveFunc,
            Func<Guid, TAssociativeModel, bool> isSameAssociationFunc,
            CancellationToken cancellationToken)
        {
            var existingAssociativeModels =
                await getExistingAssociativeModelsFunc(id, cancellationToken);

            var modelsToRemove = existingAssociativeModels
                .Where(shouldRemoveFunc)
                .ToList();

            var idsToAdd = ids
                .Where(guid => existingAssociativeModels
                    .All(model => !isSameAssociationFunc(guid, model)))
                .ToList();

            return (modelsToRemove, idsToAdd);
        }

        #endregion

        #region Role

        #region Get

        public async Task<RoleModel> GetBaseRolesForUserAsync(CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Base role lookup operation started.");
            try
            {
                var result = _authorizationCodeSet.ContainsRole(CustomerRoleCode)
                    ? await _roleRepository.GetByCodeAsync(CustomerRoleCode, cancellationToken)
                    : null;
                if (result is { RoleIsActive: false })
                {
                    result = null;
                }
                return result ?? throw new Exception("Role not found.");
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Base role lookup operation failed.");
                throw new Exception("Failed to fetch base role for user.", ex);
            }
        }

        public async Task<RoleModel> GetRoleWithPermissionsAsync(string roleCode, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Role permission lookup operation started.");
            try
            {
                var role = _authorizationCodeSet.ContainsRole(roleCode)
                    ? await _roleRepository.GetByCodeAsync(roleCode, cancellationToken)
                    : null;
                return role ?? throw new Exception($"Role with code {roleCode} not found.");
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Role permission lookup operation failed.");
                throw new Exception($"Failed to fetch permissions for role {roleCode}.", ex);
            }
        }

        public async Task<IReadOnlyList<RoleModel>> GetAllRolesWithPermissionsAsync(CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Role list operation started.");
            try
            {
                var roles = await _roleRepository.GetAllAsync(cancellationToken);
                if (roles == null || roles.Count == 0)
                {
                    throw new Exception("No roles found.");
                }
                return roles;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Role list operation failed.");
                throw new Exception("Failed to fetch roles with permissions.", ex);
            }
        }

        #endregion

        #region Add

        public async Task<int> AddRoleAsync(RoleModel roleModel, IReadOnlyList<Guid> permissionIds, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Role creation operation started.");
            try
            {
                await _roleRepository.AddAsync(roleModel, cancellationToken);
                foreach (var permissionId in permissionIds)
                {
                    var rolePermission = new RolePermissionModel(roleModel.RoleId, permissionId);
                    await _rolePermissionRepository.AddAsync(rolePermission, cancellationToken);
                }
                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                if (affectedRows <= 0)
                {
                    return affectedRows;
                }
                roleModel.SetPermissions(await _permissionRepository.GetByIdsAsync(permissionIds, cancellationToken));
                var persistedRole = await _roleRepository.GetByIdAsync(roleModel.RoleId, cancellationToken);
                if (persistedRole is { RoleIsActive: true })
                {
                    _authorizationCodeSet.AddRole(persistedRole.RoleCode);
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to add role {roleModel.RoleName} with permissions.", ex);
            }
        }

        public async Task<int> AddAccountRolesAsync(Guid accountId, IReadOnlyList<Guid> roleIds, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Account role assignment operation started.");
            try
            {
                foreach (var roleId in roleIds)
                {
                    var accountRole = new AccountRoleModel(accountId, roleId);
                    await _accountRoleRepository.AddAsync(accountRole, cancellationToken);
                }
                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                if (affectedRows > 0)
                {
                    InvalidateAccountCache(accountId);
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to add roles to account {accountId}.", ex);
            }
        }

        #endregion

        #region Update

        public async Task<int> UpdateRoleAsync(RoleModel roleModel, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Role update operation started.");
            try
            {
                var existingRole = await _roleRepository.GetTrackedByIdAsync(roleModel.RoleId, cancellationToken)
                                   ?? throw new InvalidOperationException($"Role {roleModel.RoleId} was not found.");
                if (string.Equals(existingRole.RoleCode, "admin", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ArgumentException("Cannot update admin roles.", nameof(roleModel));
                }
                var roleActiveStateChanged = existingRole.RoleIsActive != roleModel.RoleIsActive;
                existingRole.SetRoleName(roleModel.RoleName);
                if (roleModel.RoleDescription is null)
                {
                    existingRole.ClearRoleDescription();
                }
                else
                {
                    existingRole.SetRoleDescription(roleModel.RoleDescription);
                }
                existingRole.SetRoleIsActive(roleModel.RoleIsActive);
                await _roleRepository.UpdateAsync(existingRole, cancellationToken);
                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                RegisterRoleCode(existingRole);
                if (affectedRows > 0 && roleActiveStateChanged)
                {
                    await InvalidateRoleAccountsAsync(existingRole.RoleId, existingRole.RoleCode, cancellationToken);
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to update role {roleModel.RoleName}.", ex);
            }
        }

        public async Task<int> UpdateRoleAsync(RoleModel roleModel, IReadOnlyList<Guid> permissionIds, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Role and permission update operation started.");
            try
            {
                var existingRole = await _roleRepository.GetByIdAsync(roleModel.RoleId, cancellationToken)
                                   ?? throw new InvalidOperationException($"Role {roleModel.RoleId} was not found.");
                if (string.Equals(existingRole.RoleCode, "admin", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ArgumentException("Cannot update admin roles.", nameof(roleModel));
                }

                var desiredPermissionIds = permissionIds.Distinct().ToHashSet();
                var existingPermissions = await _rolePermissionRepository.GetByRoleIdAsync(roleModel.RoleId, cancellationToken);
                var permissionsToRemove = existingPermissions
                    .Where(association => !desiredPermissionIds.Contains(association.PermissionId))
                    .ToList();
                var existingPermissionIds = existingPermissions.Select(association => association.PermissionId).ToHashSet();
                var permissionsToAdd = desiredPermissionIds
                    .Where(permissionId => !existingPermissionIds.Contains(permissionId))
                    .Distinct()
                    .ToList();

                foreach (var permission in permissionsToRemove)
                    await _rolePermissionRepository.DeleteAsync(permission.RoleId, permission.PermissionId, cancellationToken);
                foreach (var permission in permissionsToAdd.Select(permissionId => new RolePermissionModel(roleModel.RoleId, permissionId)))
                    await _rolePermissionRepository.AddAsync(permission, cancellationToken);

                var roleMetadataChanged = existingRole.RoleName != roleModel.RoleName
                                          || existingRole.RoleDescription != roleModel.RoleDescription
                                          || existingRole.RoleIsActive != roleModel.RoleIsActive;
                if (roleMetadataChanged)
                {
                    existingRole.SetRoleName(roleModel.RoleName);
                    if (roleModel.RoleDescription is null)
                    {
                        existingRole.ClearRoleDescription();
                    }
                    else
                    {
                        existingRole.SetRoleDescription(roleModel.RoleDescription);
                    }
                    existingRole.SetRoleIsActive(roleModel.RoleIsActive);
                    await _roleRepository.UpdateAsync(existingRole, cancellationToken);
                }

                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                roleModel.SetPermissions(await _permissionRepository.GetByIdsAsync(desiredPermissionIds, cancellationToken));
                RegisterRoleCode(existingRole);
                if (affectedRows > 0)
                {
                    await InvalidateRoleAccountsAsync(existingRole.RoleId, existingRole.RoleCode, cancellationToken);
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to update role {roleModel.RoleName} and its permissions.", ex);
            }
        }

        public async Task<int> DeactivateRoleAsync(Guid roleId, CancellationToken cancellationToken = default)
        {
            var role = await _roleRepository.GetTrackedByIdAsync(roleId, cancellationToken)
                       ?? throw new InvalidOperationException($"Role {roleId} was not found.");
            if (string.Equals(role.RoleCode, "admin", StringComparison.OrdinalIgnoreCase))
            {
                throw new ArgumentException("The admin role cannot be deactivated.", nameof(roleId));
            }
            if (!role.RoleIsActive)
            {
                return 0;
            }

            role.SetRoleIsActive(false);
            await _roleRepository.UpdateAsync(role, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows <= 0)
            {
                return affectedRows;
            }
            _authorizationCodeSet.RemoveRole(role.RoleCode);
            await InvalidateRoleAccountsAsync(roleId, role.RoleCode, cancellationToken);
            return affectedRows;
        }

        public async Task<int> UpdateAccountRolesAsync(Guid accountId, IReadOnlyList<Guid> roleIds, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Account role update operation started.");
            try
            {
                var (rolesToRemove, rolesToAdd) = await UpdateAssociativeTableAsync(
                    accountId,
                    roleIds,
                    _accountRoleRepository.GetByAccountIdAsync,
                    association => !roleIds.Contains(association.RoleId),
                    (roleId, association) => roleId == association.RoleId,
                    cancellationToken);

                foreach (var roleToRemove in rolesToRemove)
                    await _accountRoleRepository.DeleteAsync(roleToRemove.AccountId, roleToRemove.RoleId, cancellationToken);
                foreach (var role in rolesToAdd.Select(roleToAdd => new AccountRoleModel(accountId, roleToAdd)))
                    await _accountRoleRepository.AddAsync(role, cancellationToken);

                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                if (affectedRows > 0)
                {
                    InvalidateAccountCache(accountId);
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to update account {accountId} with roles.", ex);
            }
        }

        #endregion

        private void InvalidateAccountCache(Guid accountId)
        {
            var accountKey = $"{AccountCacheKeyPrefix}id:{accountId}";
            foreach (var roleCode in _authorizationCodeSet.GetRoleCodesSnapshot())
                _memoryCache.Remove(RoleAccountsCacheKey(roleCode));
            _memoryCache.TryGetValue(accountKey, out RecordIdentityCacheEntry<AccountModel>? cachedAccountEntry);
            _memoryCache.Remove(accountKey);
            if (cachedAccountEntry is null)
            {
                return;
            }
            var cachedAccount = cachedAccountEntry.Fields;
            var normalizedEmail = cachedAccount.AccountEmail.Trim().ToUpperInvariant();
            foreach (var roles in new[] { false, true })
            foreach (var permissions in new[] { false, true })
            foreach (var profile in new[] { false, true })
                _memoryCache.Remove($"{AccountCacheKeyPrefix}email:{normalizedEmail}:roles:{roles}:permissions:{permissions}:profile:{profile}");
        }

        private void RegisterRoleCode(RoleModel role)
        {
            if (role.RoleIsActive)
            {
                _authorizationCodeSet.AddRole(role.RoleCode);
            }
            else
            {
                _authorizationCodeSet.RemoveRole(role.RoleCode);
            }
            _memoryCache.Remove(RoleAccountsCacheKey(role.RoleCode));
        }

        private async Task InvalidateRoleAccountsAsync(Guid roleId, string roleCode, CancellationToken cancellationToken)
        {
            _memoryCache.Remove(RoleAccountsCacheKey(roleCode));
            foreach (var accountRole in await _accountRoleRepository.GetByRoleIdAsync(roleId, cancellationToken))
            {
                InvalidateAccountCache(accountRole.AccountId);
            }
        }

        private static string RoleAccountsCacheKey(string roleCode)
        {
            return $"{AccountCacheKeyPrefix}role:{roleCode.Trim().ToLowerInvariant()}";
        }

        #endregion

        #region Permission

        #region Get

        public async Task<PermissionModel> GetPermissionByCodeAsync(string permissionCode, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Permission lookup operation started.");
            try
            {
                var permission = _authorizationCodeSet.ContainsPermission(permissionCode)
                    ? await _permissionRepository.GetByCodeAsync(permissionCode, cancellationToken)
                    : null;
                return permission ?? throw new Exception($"Permission with code {permissionCode} not found.");
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to fetch permission with code {permissionCode}.", ex);
            }
        }

        public async Task<IReadOnlyList<PermissionModel>> GetAllPermissionsAsync(CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Permission list operation started.");
            try
            {
                var permissions = await _permissionRepository.GetAllAsync(cancellationToken);
                if (permissions == null || !permissions.Any())
                {
                    throw new Exception("No permissions found.");
                }
                return permissions;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception("Failed to fetch all permissions.", ex);
            }
        }

        #endregion

        #region Add

        public async Task<int> AddPermissionAsync(PermissionModel permissionModel, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Permission creation operation started.");
            try
            {
                await _permissionRepository.AddAsync(permissionModel, cancellationToken);
                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                if (affectedRows > 0)
                {
                    var persistedPermission = await _permissionRepository.GetByIdAsync(permissionModel.PermissionId, cancellationToken);
                    if (persistedPermission is { PermissionIsActive: true })
                    {
                        _authorizationCodeSet.AddPermission(persistedPermission.PermissionCode);
                    }
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to add permission {permissionModel.PermissionCode}.", ex);
            }
        }

        public async Task<int> AddAccountAdditionalPermissionsAsync(Guid accountId, IReadOnlyList<Guid> permissionIds, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Account permission assignment operation started.");
            try
            {
                foreach (var permissionId in permissionIds)
                {
                    var accountPermission = new AccountAdditionalPermissionModel(accountId, permissionId);
                    await _accountAdditionalPermissionRepository.AddAsync(accountPermission, cancellationToken);
                }
                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                if (affectedRows > 0)
                {
                    InvalidateAccountCache(accountId);
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to add additional permissions to account {accountId}.", ex);
            }
        }

        #endregion

        #region Update

        public async Task<int> UpdatePermissionAsync(PermissionModel permissionModel, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Permission update operation started.");
            try
            {
                var existingPermission = await _permissionRepository.GetTrackedByIdAsync(permissionModel.PermissionId, cancellationToken)
                                         ?? throw new InvalidOperationException($"Permission {permissionModel.PermissionId} was not found.");
                if (!string.Equals(existingPermission.PermissionName, permissionModel.PermissionName, StringComparison.Ordinal))
                {
                    throw new ArgumentException("Permission names cannot be changed after creation.", nameof(permissionModel));
                }
                var permissionActiveStateChanged = existingPermission.PermissionIsActive != permissionModel.PermissionIsActive;
                if (permissionModel.PermissionDescription is null)
                {
                    existingPermission.ClearPermissionDescription();
                }
                else
                {
                    existingPermission.SetPermissionDescription(permissionModel.PermissionDescription);
                }
                existingPermission.SetPermissionIsActive(permissionModel.PermissionIsActive);
                await _permissionRepository.UpdateAsync(existingPermission, cancellationToken);
                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                RegisterPermissionCode(existingPermission);
                if (affectedRows > 0 && permissionActiveStateChanged)
                {
                    await InvalidatePermissionAccountsAsync(existingPermission.PermissionId, cancellationToken);
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to update permission {permissionModel.PermissionCode}.", ex);
            }
        }

        public async Task<int> DeactivatePermissionAsync(Guid permissionId, CancellationToken cancellationToken = default)
        {
            var permission = await _permissionRepository.GetTrackedByIdAsync(permissionId, cancellationToken)
                             ?? throw new InvalidOperationException($"Permission {permissionId} was not found.");
            if (!permission.PermissionIsActive)
            {
                return 0;
            }

            permission.SetPermissionIsActive(false);
            await _permissionRepository.UpdateAsync(permission, cancellationToken);
            var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
            if (affectedRows > 0)
            {
                _authorizationCodeSet.RemovePermission(permission.PermissionCode);
                await InvalidatePermissionAccountsAsync(permissionId, cancellationToken);
            }
            return affectedRows;
        }

        private void RegisterPermissionCode(PermissionModel permission)
        {
            if (permission.PermissionIsActive)
            {
                _authorizationCodeSet.AddPermission(permission.PermissionCode);
            }
            else
            {
                _authorizationCodeSet.RemovePermission(permission.PermissionCode);
            }
        }

        private async Task InvalidatePermissionAccountsAsync(Guid permissionId, CancellationToken cancellationToken)
        {
            var accountIds = new HashSet<Guid>();
            foreach (var association in await _accountAdditionalPermissionRepository.GetByPermissionIdAsync(permissionId, cancellationToken))
            {
                accountIds.Add(association.AccountId);
            }
            foreach (var rolePermission in await _rolePermissionRepository.GetByPermissionIdAsync(permissionId, cancellationToken))
            {
                foreach (var accountRole in await _accountRoleRepository.GetByRoleIdAsync(rolePermission.RoleId, cancellationToken))
                {
                    accountIds.Add(accountRole.AccountId);
                }
            }
            foreach (var accountId in accountIds)
            {
                InvalidateAccountCache(accountId);
            }
        }

        public async Task<int> UpdateAccountAdditionalPermissionsAsync(Guid accountId, IReadOnlyList<Guid> permissionIds, CancellationToken cancellationToken = default)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Account permission update operation started.");
            try
            {
                var (modelsToRemove, idsToAdd) =
                    await UpdateAssociativeTableAsync(
                        accountId,
                        permissionIds,
                        _accountAdditionalPermissionRepository.GetByPermissionIdAsync,
                        association => !permissionIds.Contains(association.PermissionId),
                        (permissionId, association) => permissionId == association.PermissionId,
                        cancellationToken);

                foreach (var permissionToRemove in modelsToRemove)
                    await _accountAdditionalPermissionRepository.DeleteAsync(permissionToRemove.AccountId, permissionToRemove.PermissionId, cancellationToken);
                foreach (var permission in idsToAdd.Select(permissionToAdd => new AccountAdditionalPermissionModel(accountId, permissionToAdd)))
                    await _accountAdditionalPermissionRepository.AddAsync(permission, cancellationToken);

                var affectedRows = await _unitOfWork.SaveChangesAsync(cancellationToken);
                if (affectedRows > 0)
                {
                    InvalidateAccountCache(accountId);
                }
                return affectedRows;
            }
            catch (OperationCanceledException canceledException)
            {
                throw new OperationCanceledException("Operation was canceled.", canceledException);
            }
            catch (Exception ex)
            {
                _logger.LogLayerError(_logPool, Module, Layer, ex, "Authorization application operation failed.");
                throw new Exception($"Failed to update account {accountId} with additional permissions.", ex);
            }
        }

        #endregion

        #endregion
    }
}
