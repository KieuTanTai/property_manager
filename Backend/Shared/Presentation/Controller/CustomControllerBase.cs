using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Shared.Logging;
using Shared.Security;

namespace Shared.Presentation.Controller
{
    public abstract class CustomControllerBase(
        ILogger logger,
        ILogPool logPool,
        string module,
        string layer)
        : ControllerBase, IAsyncActionFilter
    {
        private readonly ILogPool _logPool = logPool;

        private readonly ILogger _logger = logger;

        protected string Module { get; } = module;
        protected string Layer { get; } = layer;

        private IConfiguration Configuration
        {
            get => HttpContext.RequestServices.GetRequiredService<IConfiguration>();
        }

        protected bool HasValidGatewayKey()
        {
            return AuthenticatedGatewayRequest.HasValidGatewayKey(Request, Configuration);
        }

        protected bool TryGetGatewayIdentity(
            out Guid accountId,
            out HashSet<string> roles,
            out HashSet<string> permissions)
        {
            return AuthenticatedGatewayRequest.TryGetIdentity(
                Request, Configuration, out accountId, out roles, out permissions);
        }

        protected bool TryGetAuthenticatedAccountId(out Guid accountId)
        {
            return AuthenticatedGatewayRequest.TryGetAuthenticatedAccountId(
                Request, Configuration, out accountId);
        }

        protected bool HasPermission(string permissionCode)
        {
            // Permission checks are exact; a role does not imply a permission here.
            return TryGetGatewayIdentity(out _, out _, out var permissions)
                   && permissions.Contains(permissionCode);
        }

        protected bool HasRole(string roleCode)
        {
            return TryGetGatewayIdentity(out _, out var roles, out _)
                   && roles.Contains(roleCode);
        }

        [NonAction]
        public async Task OnActionExecutionAsync(
            ActionExecutingContext context,
            ActionExecutionDelegate next)
        {
            var actionName = context.ActionDescriptor.DisplayName ?? "Unknown action";

            _logger.LogLayerDebug(_logPool, Module, Layer,
                $"Request started for {actionName}.");

            try
            {
                var executedContext = await next();
                if (executedContext is { Exception: {} exception, ExceptionHandled: false })
                {
                    _logger.LogLayerError(_logPool, Module, Layer, exception,
                        $"Request failed for {actionName}.");
                    return;
                }

                var statusCode = executedContext.Result is IStatusCodeActionResult { StatusCode: not null } statusResult
                    ? statusResult.StatusCode.Value
                    : context.HttpContext.Response.StatusCode;
                if (statusCode >= StatusCodes.Status400BadRequest)
                {
                    _logger.LogLayerWarning(_logPool, Module, Layer,
                        $"Request completed for {actionName} with HTTP {statusCode}.");
                }
                else
                {
                    _logger.LogLayerInformation(_logPool, Module, Layer,
                        $"Request completed for {actionName} with HTTP {statusCode}.");
                }
            }
            catch (Exception exception)
            {
                _logger.LogLayerError(_logPool, Module, Layer, exception,
                    $"Request failed for {actionName}.");
                throw;
            }
            finally
            {
                await _logPool.FlushAsync(Module, Layer, CancellationToken.None);
            }
        }
    }
}
