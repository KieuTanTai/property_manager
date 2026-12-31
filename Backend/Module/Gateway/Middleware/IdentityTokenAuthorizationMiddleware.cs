using System.Net;
using System.Text.Json;
using Gateway.Interfaces.Authorization;
using Shared.Logging;

namespace Gateway.Middleware
{
    public sealed class IdentityTokenAuthorizationMiddleware(
        RequestDelegate next,
        IIdentityTokenAuthorizationService tokenAuthorizationService,
        ILogger<IdentityTokenAuthorizationMiddleware> logger,
        ILogPool logPool)
    {
        private const string AuthenticatedAccountIdItemKey = "Gateway.AuthenticatedAccountId";

        private const string Module = "Gateway";

        private const string Layer = "Middleware";

        private readonly ILogPool _logPool = logPool;

        private readonly ILogger<IdentityTokenAuthorizationMiddleware> _logger = logger;

        private readonly RequestDelegate _next = next;

        private readonly IIdentityTokenAuthorizationService _tokenAuthorizationService = tokenAuthorizationService;

        #region Public Endpoint Rules

        private static bool IsPublicEndpoint(string method, PathString path)
        {
            if (path.Equals("/api/account/login", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/account/login/google", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/account/register", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/account/session-instance", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (HttpMethods.IsPost(method)
                && path.Equals("/api/contact/consultation", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (!HttpMethods.IsGet(method))
            {
                return false;
            }

            return path.Equals("/api/contact", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/premise", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/location", StringComparison.OrdinalIgnoreCase);
        }

        #endregion

        #region Response Handling

        private static async Task RejectAsync(HttpContext context, int statusCode, string message)
        {
            context.Response.StatusCode = statusCode;
            await context.Response.WriteAsJsonAsync(new { error = message }, context.RequestAborted);
        }

        #endregion

        #region Middleware Entry

        public async Task InvokeAsync(HttpContext context)
        {
            await ProcessRequestAsync(context);
        }

        private async Task ProcessRequestAsync(HttpContext context)
        {
            if (await ProcessPublicRequestAsync(context))
            {
                return;
            }

            var accessToken = GetAccessToken(context);
            if (!await ValidateAccessTokenAsync(context, accessToken))
            {
                return;
            }
            if (!await EstablishAuthenticatedIdentityAsync(context, accessToken))
            {
                return;
            }
            if (!await AuthorizeTicketRequestAsync(context, accessToken))
            {
                return;
            }
            if (!await AuthorizeCustomerPendingContractActionAsync(context, accessToken))
            {
                return;
            }
            if (!await AuthorizeRegulationRequestAsync(context, accessToken))
            {
                return;
            }
            if (!await AuthorizeBusinessCatalogRequestAsync(context, accessToken))
            {
                return;
            }
            if (!await AuthorizePremiseManagementRequestAsync(context, accessToken))
            {
                return;
            }
            await _next(context);
        }

        #endregion

        #region Request Pipeline

        private async Task<bool> ProcessPublicRequestAsync(HttpContext context)
        {
            if (!IsPublicEndpoint(context.Request.Method, context.Request.Path))
            {
                return false;
            }

            await _next(context);
            return true;
        }

        private static string GetAccessToken(HttpContext context)
        {
            var authorizationHeader = context.Request.Headers.Authorization.ToString();
            return authorizationHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
                ? authorizationHeader["Bearer ".Length..].Trim()
                : context.Request.Query["access_token"].ToString().Trim();
        }

        private async Task<bool> ValidateAccessTokenAsync(HttpContext context, string accessToken)
        {
            if (string.IsNullOrWhiteSpace(accessToken))
            {
                _logger.LogLayerWarning(_logPool, Module, Layer,
                    "Request rejected because a bearer access token is missing.");
                await RejectAsync(context, StatusCodes.Status401Unauthorized,
                    "Bearer access token is required.");
                return false;
            }

            var statusCode = await _tokenAuthorizationService.AuthorizeAsync(accessToken,
                context.RequestAborted);
            if (statusCode is not null)
            {
                if (statusCode == HttpStatusCode.NoContent)
                {
                    return true;
                }
                await RejectInvalidAccessTokenAsync(context, statusCode.Value);
                return false;
            }

            _logger.LogLayerWarning(_logPool, Module, Layer,
                "Request rejected because the identity module could not be reached.");
            await RejectAsync(context, StatusCodes.Status503ServiceUnavailable,
                "Identity module is unavailable.");
            return false;
        }

        private async Task RejectInvalidAccessTokenAsync(HttpContext context, HttpStatusCode statusCode)
        {
            if (statusCode == HttpStatusCode.Forbidden)
            {
                _logger.LogLayerError(_logPool, Module, Layer,
                    new InvalidOperationException("Identity rejected the Gateway API key."),
                    "Request rejected because Gateway and Identity internal API keys do not match.");
                await RejectAsync(context, StatusCodes.Status503ServiceUnavailable,
                    "Gateway and Identity internal API keys do not match.");
                return;
            }

            _logger.LogLayerWarning(_logPool, Module, Layer,
                $"Request rejected because the access token is invalid. Identity module returned {statusCode}.");
            await RejectAsync(context, StatusCodes.Status401Unauthorized, "Access token is invalid.");
        }

        private static async Task<bool> EstablishAuthenticatedIdentityAsync(HttpContext context, string accessToken)
        {
            var accountId = TryGetAccountId(accessToken);
            var gatewayApiKey = context.RequestServices
                .GetRequiredService<IConfiguration>()["INTERNAL_GATEWAY_API_KEY"];
            if (!Guid.TryParse(accountId, out _) || string.IsNullOrWhiteSpace(gatewayApiKey))
            {
                await RejectAsync(context, StatusCodes.Status401Unauthorized,
                    "Authenticated account identity could not be established.");
                return false;
            }

            context.Request.Headers["X-Authenticated-Account-Id"] = accountId;
            context.Request.Headers["X-Internal-Gateway-Key"] = gatewayApiKey;
            context.Items[AuthenticatedAccountIdItemKey] = accountId;
            return true;
        }

        #endregion

        #region Request Authorization

        private static async Task<bool> AuthorizeCustomerPendingContractActionAsync(
            HttpContext context, string accessToken)
        {
            if (!HttpMethods.IsPost(context.Request.Method)
                || !IsCustomerPendingContractActionEndpoint(context.Request.Path))
            {
                return true;
            }

            var action = await ReadCustomerSignatureActionAsync(context.Request);
            var permission = action switch
            {
                "Sign" => "CONTRACT_SIGN",
                "Cancel" => "CONTRACT_CANCEL",
                _ => null
            };
            var claims = ReadTokenClaims(accessToken);
            var roles = claims.GetValueOrDefault("roles") ?? [];
            var permissions = claims.GetValueOrDefault("permissions") ?? [];
            if (permission is not null
                && HasRole(roles, "CUSTOMER")
                && HasPermission(permissions, "CONTRACT_READ_OWN")
                && HasPermission(permissions, permission))
            {
                return true;
            }

            await RejectAsync(context, permission is null ? StatusCodes.Status400BadRequest : StatusCodes.Status403Forbidden,
                permission is null
                    ? "Action must be Sign or Cancel."
                    : $"Customer role with {permission} permission is required.");
            return false;
        }

        private static bool IsCustomerPendingContractActionEndpoint(PathString path)
        {
            var segments = path.Value?.Split('/', StringSplitOptions.RemoveEmptyEntries) ?? [];
            return segments.Length == 4
                   && segments[0].Equals("api", StringComparison.OrdinalIgnoreCase)
                   && segments[1].Equals("contract", StringComparison.OrdinalIgnoreCase)
                   && Guid.TryParse(segments[2], out _)
                   && segments[3].Equals("customer-pending-action", StringComparison.OrdinalIgnoreCase);
        }

        private static async Task<string?> ReadCustomerSignatureActionAsync(HttpRequest request)
        {
            request.EnableBuffering();
            try
            {
                using var document = await JsonDocument.ParseAsync(request.Body,
                    cancellationToken: request.HttpContext.RequestAborted);
                request.Body.Position = 0;
                return document.RootElement.TryGetProperty("action", out var action)
                       && action.ValueKind == JsonValueKind.String
                    ? action.GetString()
                    : null;
            }
            catch (JsonException)
            {
                request.Body.Position = 0;
                return null;
            }
        }

        private static async Task<bool> AuthorizeTicketRequestAsync(HttpContext context, string accessToken)
        {
            if (HttpMethods.IsPut(context.Request.Method)
                && context.Request.Path.Equals("/api/ticket", StringComparison.OrdinalIgnoreCase)
                && await RequestContainsCustomerContractRequestAsync(context.Request))
            {
                var handlerClaims = ReadTokenClaims(accessToken);
                var handlerPermissions = handlerClaims.GetValueOrDefault("permissions") ?? [];
                if (HasPermission(handlerPermissions, "TICKET_REQUEST_HANDLE"))
                {
                    return true;
                }
                await RejectAsync(context, StatusCodes.Status403Forbidden,
                    "TICKET_REQUEST_HANDLE permission is required to process this request.");
                return false;
            }

            if (HttpMethods.IsPost(context.Request.Method)
                && context.Request.Path.Equals("/api/ticket/customer-contract-end-request", StringComparison.OrdinalIgnoreCase))
            {
                var customerClaims = ReadTokenClaims(accessToken);
                var customerRoles = customerClaims.GetValueOrDefault("roles") ?? [];
                var customerPermissions = customerClaims.GetValueOrDefault("permissions") ?? [];
                if (HasRole(customerRoles, "CUSTOMER") && HasPermission(customerPermissions, "CONTRACT_READ_OWN"))
                {
                    return true;
                }
                await RejectAsync(context, StatusCodes.Status403Forbidden,
                    "Customer contract access is required to request contract cancellation or termination.");
                return false;
            }

            if (!HttpMethods.IsPost(context.Request.Method)
                || !IsTicketCreationEndpoint(context.Request.Path))
            {
                return true;
            }

            var claims = ReadTokenClaims(accessToken);
            if (!claims.TryGetValue("roles", out var roles) || roles.Count == 0)
            {
                await RejectAsync(context, StatusCodes.Status403Forbidden,
                    "An assigned role is required to create tickets.");
                return false;
            }

            var permissions = claims.GetValueOrDefault("permissions") ?? [];
            if (!await RequestContainsViolationTicketAsync(context.Request)
                || HasPermission(permissions, "TICKET_VIOLATION_CREATE"))
            {
                return true;
            }
            await RejectAsync(context, StatusCodes.Status403Forbidden,
                "TICKET_VIOLATION_CREATE permission is required.");
            return false;
        }

        private static async Task<bool> RequestContainsCustomerContractRequestAsync(HttpRequest request)
        {
            request.EnableBuffering();
            using var reader = new StreamReader(request.Body, leaveOpen: true);
            var body = await reader.ReadToEndAsync();
            request.Body.Position = 0;
            try
            {
                using var document = JsonDocument.Parse(body);
                if (!document.RootElement.TryGetProperty("content", out var contentElement)
                    || contentElement.ValueKind != JsonValueKind.String)
                {
                    return false;
                }
                var content = contentElement.GetString() ?? string.Empty;
                var separatorIndex = content.IndexOf(" - ", StringComparison.Ordinal);
                return separatorIndex > 0 && Guid.TryParse(content[..separatorIndex], out _);
            }
            catch (JsonException)
            {
                return false;
            }
        }

        private static async Task<bool> AuthorizeRegulationRequestAsync(HttpContext context, string accessToken)
        {
            if (!IsRegulationEndpoint(context.Request.Path))
            {
                return true;
            }

            var claims = ReadTokenClaims(accessToken);
            if (!claims.TryGetValue("roles", out var roles) || roles.Count == 0)
            {
                await RejectAsync(context, StatusCodes.Status403Forbidden,
                    "An assigned role is required to access regulations.");
                return false;
            }

            if (HttpMethods.IsGet(context.Request.Method))
            {
                return true;
            }

            var permissions = claims.GetValueOrDefault("permissions") ?? [];
            var hasRegulationWritePermissions = HasPermission(permissions, "CONTRACT_REGULATION_CREATE")
                                                || HasPermission(permissions, "CONTRACT_REGULATION_UPDATE");
            var isManagementRole = HasRole(roles, "MANAGER") || HasRole(roles, "ADMIN");
            var authorized = hasRegulationWritePermissions
                ? HttpMethods.IsPost(context.Request.Method)
                    ? HasPermission(permissions, "CONTRACT_REGULATION_CREATE")
                    : HttpMethods.IsPut(context.Request.Method)
                        ? HasPermission(permissions, "CONTRACT_REGULATION_UPDATE")
                        : HttpMethods.IsDelete(context.Request.Method)
                          && HasPermission(permissions, "CONTRACT_REGULATION_REVOKE")
                : isManagementRole;

            if (authorized)
            {
                return true;
            }
            await RejectAsync(context, StatusCodes.Status403Forbidden,
                "The account is not allowed to manage regulations.");
            return false;
        }

        private static async Task<bool> AuthorizeBusinessCatalogRequestAsync(HttpContext context,
            string accessToken)
        {
            if (!IsBusinessCatalogMutation(context.Request.Method, context.Request.Path))
            {
                return true;
            }

            var claims = ReadTokenClaims(accessToken);
            var roles = claims.GetValueOrDefault("roles") ?? [];
            var permissions = claims.GetValueOrDefault("permissions") ?? [];
            var isManagementRole = HasRole(roles, "MANAGER") || HasRole(roles, "ADMIN");
            var requiredPermission = GetBusinessCatalogPermission(context.Request.Method,
                context.Request.Path);
            var authorized = isManagementRole
                             && HasPermission(permissions, requiredPermission);

            if (authorized)
            {
                return true;
            }
            await RejectAsync(context, StatusCodes.Status403Forbidden,
                "The account is not allowed to manage business types and products.");
            return false;
        }

        private static async Task<bool> AuthorizePremiseManagementRequestAsync(HttpContext context,
            string accessToken)
        {
            if (!IsPremiseManagementMutation(context.Request.Method, context.Request.Path))
            {
                return true;
            }

            var claims = ReadTokenClaims(accessToken);
            var roles = claims.GetValueOrDefault("roles") ?? [];
            var permissions = claims.GetValueOrDefault("permissions") ?? [];
            var requiredPermission = GetPremiseManagementPermission(context.Request.Method,
                context.Request.Path);
            var hasActionPermission = requiredPermission is not null
                                      && HasPermission(permissions, requiredPermission);
            var hasAnyPremiseManagementPermission = permissions.Any(IsPremiseWritePermission);
            var isManagementRole = HasRole(roles, "MANAGER") || HasRole(roles, "ADMIN");
            if (!hasAnyPremiseManagementPermission ? isManagementRole : hasActionPermission)
            {
                return true;
            }

            await RejectAsync(context, StatusCodes.Status403Forbidden,
                "The account is not allowed to manage premises or locations.");
            return false;
        }

        #endregion

        #region Endpoint and Permission Rules

        private static bool IsTicketCreationEndpoint(PathString path)
        {
            return path.Equals("/api/ticket", StringComparison.OrdinalIgnoreCase)
                   || path.Equals("/api/ticket/batch", StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsRegulationEndpoint(PathString path)
        {
            return path.Equals("/api/regulation", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/regulation", StringComparison.OrdinalIgnoreCase);
        }

        private static bool HasPermission(IEnumerable<string> permissions, string expected)
        {
            return permissions.Contains(expected, StringComparer.OrdinalIgnoreCase);
        }

        private static bool HasRole(IEnumerable<string> roles, string expected)
        {
            return roles.Contains(expected, StringComparer.OrdinalIgnoreCase);
        }

        private static bool IsBusinessCatalogMutation(string method, PathString path)
        {
            if (HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method))
            {
                return false;
            }

            return path.StartsWithSegments("/api/businesstype", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/business-type", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/product", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/premise", StringComparison.OrdinalIgnoreCase)
                   && path.Value?.Contains("/business-types", StringComparison.OrdinalIgnoreCase) == true;
        }

        private static bool IsPremiseManagementMutation(string method, PathString path)
        {
            if (HttpMethods.IsGet(method)
                || HttpMethods.IsHead(method)
                || HttpMethods.IsOptions(method)
                || IsBusinessCatalogMutation(method, path))
            {
                return false;
            }

            return path.StartsWithSegments("/api/premise", StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments("/api/location", StringComparison.OrdinalIgnoreCase);
        }

        private static string? GetPremiseManagementPermission(string method, PathString path)
        {
            var value = path.Value ?? string.Empty;
            if (path.StartsWithSegments("/api/location", StringComparison.OrdinalIgnoreCase))
            {
                return method switch
                {
                    "POST" => "PREMISE_LOCATION_CREATE",
                    "PUT" => "PREMISE_LOCATION_UPDATE",
                    "DELETE" => "PREMISE_LOCATION_REVOKE",
                    _ => null
                };
            }

            if (value.Contains("/images", StringComparison.OrdinalIgnoreCase))
            {
                return HttpMethods.IsDelete(method) ? "PREMISE_MEDIA_DELETE_HARD" : "PREMISE_UPDATE";
            }

            return method switch
            {
                "POST" => "PREMISE_CREATE",
                "PUT" => "PREMISE_UPDATE",
                "PATCH" => "PREMISE_STATUS_UPDATE",
                "DELETE" => "PREMISE_UPDATE",
                _ => null
            };
        }

        private static bool IsPremiseWritePermission(string permission)
        {
            return permission.ToUpperInvariant() is "PREMISE_CREATE"
                or "PREMISE_UPDATE"
                or "PREMISE_BUSINESS_CREATE"
                or "PREMISE_BUSINESS_ASSIGN"
                or "PREMISE_BUSINESS_REVOKE"
                or "PREMISE_WHITELIST_CREATE"
                or "PREMISE_WHITELIST_REVOKE"
                or "PREMISE_LOCATION_CREATE"
                or "PREMISE_LOCATION_UPDATE"
                or "PREMISE_LOCATION_REVOKE"
                or "PREMISE_STATUS_UPDATE"
                or "PREMISE_MEDIA_DELETE_HARD";
        }

        private static string GetBusinessCatalogPermission(string method, PathString path)
        {
            var value = path.Value ?? string.Empty;
            if (value.Contains("/business-types", StringComparison.OrdinalIgnoreCase))
            {
                return HttpMethods.IsDelete(method) ? "PREMISE_BUSINESS_REVOKE" : "PREMISE_BUSINESS_ASSIGN";
            }

            if (path.StartsWithSegments("/api/businesstype", StringComparison.OrdinalIgnoreCase)
                || path.StartsWithSegments("/api/business-type", StringComparison.OrdinalIgnoreCase))
            {
                return method is "PATCH" or "DELETE" ? "PREMISE_BUSINESS_REVOKE" : "PREMISE_BUSINESS_CREATE";
            }

            return method is "DELETE" ? "PREMISE_WHITELIST_REVOKE" : "PREMISE_WHITELIST_CREATE";
        }

        #endregion

        #region Ticket Payload Inspection

        private static async Task<bool> RequestContainsViolationTicketAsync(HttpRequest request)
        {
            request.EnableBuffering();
            try
            {
                using var document = await JsonDocument.ParseAsync(request.Body,
                    cancellationToken: request.HttpContext.RequestAborted);
                request.Body.Position = 0;

                return document.RootElement.ValueKind switch
                {
                    JsonValueKind.Object => IsViolationTicket(document.RootElement),
                    JsonValueKind.Array => document.RootElement.EnumerateArray().Any(IsViolationTicket),
                    _ => false
                };
            }
            catch (JsonException)
            {
                request.Body.Position = 0;
                return false;
            }
        }

        private static bool IsViolationTicket(JsonElement ticket)
        {
            if (!ticket.TryGetProperty("type", out var type))
            {
                return false;
            }

            return type.ValueKind == JsonValueKind.String
                ? string.Equals(type.GetString(), "Violation", StringComparison.OrdinalIgnoreCase)
                : type.ValueKind == JsonValueKind.Number && type.TryGetInt32(out var value) && value == 2;
        }

        #endregion

        #region Token Claims

        private static Dictionary<string, List<string>> ReadTokenClaims(string accessToken)
        {
            var parts = accessToken.Split('.');
            if (parts.Length != 3)
            {
                return new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            }

            using var document = JsonDocument.Parse(Convert.FromBase64String(PadBase64Url(parts[1])));
            var claims = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
            foreach (var property in document.RootElement.EnumerateObject())
                claims[property.Name] = property.Value.ValueKind switch
                {
                    JsonValueKind.Array => property.Value.EnumerateArray().Where(value => value.ValueKind == JsonValueKind.String).Select(value => value.GetString()!).ToList(),
                    JsonValueKind.String => [property.Value.GetString()!],
                    JsonValueKind.Number => [property.Value.GetRawText()],
                    JsonValueKind.True => [bool.TrueString],
                    JsonValueKind.False => [bool.FalseString],
                    _ => []
                };

            return claims;
        }

        private static string? TryGetAccountId(string accessToken)
        {
            var parts = accessToken.Split('.');
            if (parts.Length != 3)
            {
                return null;
            }

            var payload = Convert.FromBase64String(PadBase64Url(parts[1]));
            using var document = JsonDocument.Parse(payload);
            var root = document.RootElement;
            if (root.TryGetProperty("sub", out var sub))
            {
                return sub.GetString();
            }
            return root.TryGetProperty("http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier",
                out var nameIdentifier)
                ? nameIdentifier.GetString()
                : null;
        }

        private static string PadBase64Url(string value)
        {
            var padded = value.Replace('-', '+').Replace('_', '/');
            return (padded.Length % 4) switch
            {
                2 => padded + "==",
                3 => padded + "=",
                _ => padded
            };
        }

        #endregion
    }
}