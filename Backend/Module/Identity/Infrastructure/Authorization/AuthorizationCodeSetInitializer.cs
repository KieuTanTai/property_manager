using Identity.Infrastructure.Persistence.DbContext;
using Microsoft.EntityFrameworkCore;
using Shared.Logging;

namespace Identity.Infrastructure.Authorization
{
    public sealed class AuthorizationCodeSetInitializer(
        IServiceScopeFactory scopeFactory,
        AuthorizationCodeSet codeSet,
        ILogger<AuthorizationCodeSetInitializer> logger,
        ILogPool logPool) : IHostedService
    {
        private const string Module = "Identity";

        private const string Layer = "Infrastructure/Authorization";

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<AuthorizationCodeSetInitializer> _logger = logger;

        public async Task StartAsync(CancellationToken cancellationToken)
        {
            _logger.LogLayerDebug(_logPool, Module, Layer, "Authorization code set initialization started.");
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();

                var roleCodes = await db.Roles
                    .AsNoTracking()
                    .Where(role => role.RoleIsActive)
                    .Select(role => role.RoleCode)
                    .ToListAsync(cancellationToken);
                var permissionCodes = await db.Permissions
                    .AsNoTracking()
                    .Where(permission => permission.PermissionIsActive)
                    .Select(permission => permission.PermissionCode)
                    .ToListAsync(cancellationToken);

                codeSet.Initialize(roleCodes, permissionCodes);
                _logger.LogLayerInformation(
                    _logPool,
                    Module,
                    Layer,
                    $"Loaded {roleCodes.Count} active role codes and {permissionCodes.Count} active permission codes.");
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                _logger.LogLayerError(
                    _logPool,
                    Module,
                    Layer,
                    exception,
                    "Authorization code set initialization failed.");
                throw;
            }
        }

        public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
