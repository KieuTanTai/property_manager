using Gateway.Authorization.Record;
using Gateway.Interfaces.Authorization;

namespace Gateway.Authorization.ModuleRule
{
    public sealed class PremisePermissionRule : IApiPermissionRule
    {
        private const string PremiseRoute = "/api/premise";

        private const string LocationRoute = "/api/location";

        private const string ProductRoute = "/api/product";

        private const string BusinessTypeRoute = "/api/businesstype";

        private const string BusinessTypeAliasRoute = "/api/business-type";

        public bool Matches(HttpContext context)
        {
            var path = context.Request.Path;
            return StartsWithRoute(path, PremiseRoute)
                   || StartsWithRoute(path, LocationRoute)
                   || StartsWithRoute(path, ProductRoute)
                   || StartsWithRoute(path, BusinessTypeRoute)
                   || StartsWithRoute(path, BusinessTypeAliasRoute);
        }

        public Task<RecordAuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request)
        {
            var path = request.HttpContext.Request.Path;
            var method = request.HttpContext.Request.Method;

            if (RequestHttpMethods.IsRead(method))
            {
                return Task.FromResult(AuthorizeRead(request, path));
            }

            return IsBusinessCatalogPath(path) ? Task.FromResult(AuthorizeBusinessCatalogMutation(request, method, path)) : Task.FromResult(IsPremiseOrLocationPath(path) ? AuthorizePremiseMutation(request, method, path) : RecordAuthorizationDecision.Allow);
        }

        private static RecordAuthorizationDecision AuthorizeRead(AuthorizationRequestContext request, PathString path)
        {
            if (IsBusinessTypeRead(path))
            {
                return request.RequireAny("PREMISE_WHITELIST_READ permission is required.",
                    "PREMISE_WHITELIST_READ");
            }

            if (StartsWithRoute(path, PremiseRoute) || StartsWithRoute(path, LocationRoute))
            {
                return request.RequireAny("PREMISE_READ_LIST permission is required to read premise data.",
                    "PREMISE_READ_LIST");
            }

            return RecordAuthorizationDecision.Allow;
        }

        private static RecordAuthorizationDecision AuthorizeBusinessCatalogMutation(
            AuthorizationRequestContext request, string method, PathString path)
        {
            var permission = GetBusinessCatalogPermission(method, path);
            return permission is null
                ? RecordAuthorizationDecision.Allow
                : request.RequireAny($"{permission} permission is required.", permission);
        }

        private static RecordAuthorizationDecision AuthorizePremiseMutation(AuthorizationRequestContext request,
            string method, PathString path)
        {
            var permission = GetPremiseManagementPermission(method, path);
            return permission is null
                ? RecordAuthorizationDecision.Allow
                : request.RequireAny($"{permission} permission is required.", permission);
        }

        private static string? GetPremiseManagementPermission(string method, PathString path)
        {
            if (StartsWithRoute(path, LocationRoute))
            {
                return method switch
                {
                    "POST" => "PREMISE_LOCATION_CREATE",
                    "PUT" => "PREMISE_LOCATION_UPDATE",
                    "DELETE" => "PREMISE_LOCATION_REVOKE",
                    _ => null
                };
            }

            if (path.Value?.Contains("/images", StringComparison.OrdinalIgnoreCase) == true)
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

        private static string? GetBusinessCatalogPermission(string method, PathString path)
        {
            if (path.Value?.Contains("/business-types", StringComparison.OrdinalIgnoreCase) == true)
            {
                return HttpMethods.IsDelete(method) ? "PREMISE_BUSINESS_REVOKE" : "PREMISE_BUSINESS_ASSIGN";
            }

            if (StartsWithRoute(path, BusinessTypeRoute) || StartsWithRoute(path, BusinessTypeAliasRoute))
            {
                return method switch
                {
                    "PATCH" or "DELETE" => "PREMISE_BUSINESS_REVOKE",
                    "POST" or "PUT" => "PREMISE_BUSINESS_CREATE",
                    _ => null
                };
            }

            return method switch
            {
                "DELETE" => "PREMISE_WHITELIST_REVOKE",
                "POST" or "PUT" or "PATCH" => "PREMISE_WHITELIST_CREATE",
                _ => null
            };
        }

        private static bool IsBusinessCatalogPath(PathString path)
        {
            return StartsWithRoute(path, ProductRoute)
                   || StartsWithRoute(path, BusinessTypeRoute)
                   || StartsWithRoute(path, BusinessTypeAliasRoute)
                   || StartsWithRoute(path, PremiseRoute)
                   && path.Value?.Contains("/business-types", StringComparison.OrdinalIgnoreCase) == true;
        }

        private static bool IsBusinessTypeRead(PathString path)
        {
            return StartsWithRoute(path, ProductRoute)
                   || StartsWithRoute(path, BusinessTypeRoute)
                   || StartsWithRoute(path, BusinessTypeAliasRoute)
                   || StartsWithRoute(path, PremiseRoute)
                   && path.Value?.Contains("/business-types", StringComparison.OrdinalIgnoreCase) == true;
        }

        private static bool IsPremiseOrLocationPath(PathString path)
        {
            return StartsWithRoute(path, PremiseRoute) || StartsWithRoute(path, LocationRoute);
        }

        private static bool StartsWithRoute(PathString path, string route)
        {
            return path.Equals(route, StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments(route, StringComparison.OrdinalIgnoreCase);
        }
    }
}
