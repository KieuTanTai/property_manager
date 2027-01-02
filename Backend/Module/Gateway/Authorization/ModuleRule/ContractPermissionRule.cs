using Gateway.Authorization.Record;
using Gateway.Interfaces.Authorization;

namespace Gateway.Authorization.ModuleRule
{
    public sealed class ContractPermissionRule : IApiPermissionRule
    {
        private const string ContractRoute = "/api/contract";

        private const string RegulationRoute = "/api/regulation";

        private const string InvoiceRoute = "/api/invoice";

        private const string ReceiptRoute = "/api/receipt";

        private const string ViolationRoute = "/api/violation";

        public bool Matches(HttpContext context)
        {
            var path = context.Request.Path;
            return StartsWithRoute(path, ContractRoute)
                   || StartsWithRoute(path, RegulationRoute)
                   || StartsWithRoute(path, InvoiceRoute)
                   || StartsWithRoute(path, ReceiptRoute)
                   || StartsWithRoute(path, ViolationRoute);
        }

        public async Task<RecordAuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request)
        {
            var path = request.HttpContext.Request.Path;
            var method = request.HttpContext.Request.Method;

            if (StartsWithRoute(path, RegulationRoute))
            {
                return AuthorizeRegulations(request, method);
            }

            if (StartsWithRoute(path, ContractRoute))
            {
                if (HttpMethods.IsPost(method) && IsCustomerPendingAction(path))
                {
                    return await AuthorizeCustomerPendingActionAsync(request);
                }

                return AuthorizeContracts(request, method);
            }

            if (StartsWithRoute(path, InvoiceRoute))
            {
                return AuthorizeInvoices(request, method, path);
            }

            if (StartsWithRoute(path, ReceiptRoute))
            {
                return AuthorizeReceipts(request, method, path);
            }

            return StartsWithRoute(path, ViolationRoute) ? AuthorizeViolations(request, method) : RecordAuthorizationDecision.Allow;
        }

        private static RecordAuthorizationDecision AuthorizeContracts(AuthorizationRequestContext request,
            string method)
        {
            if (RequestHttpMethods.IsRead(method))
            {
                return request.RequireAny(
                    "CONTRACT_READ_LIST permission is required for this unfiltered contract query.",
                    "CONTRACT_READ_LIST");
            }

            if (HttpMethods.IsPost(method))
            {
                return request.RequireAny("CONTRACT_CREATE permission is required.", "CONTRACT_CREATE");
            }

            if (HttpMethods.IsPut(method))
            {
                return request.RequireAny("CONTRACT_UPDATE permission is required.", "CONTRACT_UPDATE");
            }

            return HttpMethods.IsDelete(method) ? request.RequireAny("CONTRACT_TERMINATE permission is required.", "CONTRACT_TERMINATE") : RecordAuthorizationDecision.Allow;
        }

        private static RecordAuthorizationDecision AuthorizeRegulations(AuthorizationRequestContext request,
            string method)
        {
            if (RequestHttpMethods.IsRead(method))
            {
                return request.RequireAny("CONTRACT_REGULATION_READ permission is required.",
                    "CONTRACT_REGULATION_READ");
            }

            var permission = method switch
            {
                "POST" => "CONTRACT_REGULATION_CREATE",
                "PUT" => "CONTRACT_REGULATION_UPDATE",
                "DELETE" => "CONTRACT_REGULATION_REVOKE",
                _ => null
            };

            return permission is null
                ? RecordAuthorizationDecision.Allow
                : request.RequireAny($"{permission} permission is required.", permission);
        }

        private static RecordAuthorizationDecision AuthorizeInvoices(AuthorizationRequestContext request,
            string method, PathString path)
        {
            if (HttpMethods.IsPost(method) && IsInvoicePaymentCreate(path))
            {
                return request.RequireAny("INVOICE_PAY permission is required.", "INVOICE_PAY");
            }

            if (RequestHttpMethods.IsRead(method) && IsInvoicePaymentStatus(path))
            {
                return request.RequireAny(
                    "INVOICE_READ_OWN or INVOICE_READ_LIST permission is required to check this payment.",
                    "INVOICE_READ_OWN", "INVOICE_READ_LIST");
            }

            if (RequestHttpMethods.IsRead(method))
            {
                return request.RequireAny(
                    "INVOICE_READ_LIST permission is required for this unfiltered invoice query.",
                    "INVOICE_READ_LIST");
            }

            if (HttpMethods.IsPost(method))
            {
                return request.RequireAny("INVOICE_CREATE permission is required.", "INVOICE_CREATE");
            }

            if (HttpMethods.IsPut(method) || HttpMethods.IsPatch(method))
            {
                return request.RequireAny(
                    "INVOICE_UPDATE or INVOICE_STATUS_UPDATE permission is required.",
                    "INVOICE_UPDATE", "INVOICE_STATUS_UPDATE");
            }

            return RecordAuthorizationDecision.Allow;
        }

        private static RecordAuthorizationDecision AuthorizeReceipts(AuthorizationRequestContext request,
            string method, PathString path)
        {
            if (RequestHttpMethods.IsRead(method))
            {
                var accountId = AuthorizationRequestContext.GetAccountIdFromPath(path,
                    $"{ReceiptRoute}/by-account/");
                if (accountId is not null
                    && request.IsAuthenticatedAccount(accountId)
                    && request.HasPermission("RECEIPT_READ_OWN"))
                {
                    return RecordAuthorizationDecision.Allow;
                }

                return request.RequireAny("RECEIPT_READ_LIST permission is required for this receipt query.",
                    "RECEIPT_READ_LIST");
            }

            if (HttpMethods.IsPost(method) || HttpMethods.IsPut(method))
            {
                return request.RequireAny("RECEIPT_CREATE permission is required.", "RECEIPT_CREATE");
            }

            return RecordAuthorizationDecision.Allow;
        }

        private static RecordAuthorizationDecision AuthorizeViolations(AuthorizationRequestContext request,
            string method)
        {
            if (RequestHttpMethods.IsRead(method))
            {
                return request.RequireAny(
                    "CONTRACT_VIOLATION_READ permission is required for this unfiltered violation query.",
                    "CONTRACT_VIOLATION_READ");
            }

            if (HttpMethods.IsPost(method))
            {
                return request.RequireAny("CONTRACT_VIOLATION_CREATE permission is required.",
                    "CONTRACT_VIOLATION_CREATE");
            }

            if (HttpMethods.IsPut(method) || HttpMethods.IsDelete(method))
            {
                return request.RequireAny(
                    "CONTRACT_VIOLATION_UPDATE or CONTRACT_VIOLATION_STATUS_UPDATE permission is required.",
                    "CONTRACT_VIOLATION_UPDATE", "CONTRACT_VIOLATION_STATUS_UPDATE");
            }

            return RecordAuthorizationDecision.Allow;
        }

        private static async Task<RecordAuthorizationDecision> AuthorizeCustomerPendingActionAsync(
            AuthorizationRequestContext request)
        {
            var document = await RequestBodyReader.ReadJsonAsync(request.HttpContext.Request);
            if (document is null)
            {
                return RecordAuthorizationDecision.Deny("Action body must be valid JSON.",
                    StatusCodes.Status400BadRequest);
            }

            using (document)
            {
                var action = RequestBodyReader.TryGetStringProperty(document.RootElement, "action", out var value)
                    ? value
                    : null;
                var permission = action switch
                {
                    "Sign" => "CONTRACT_SIGN",
                    "Cancel" => "CONTRACT_CANCEL",
                    _ => null
                };

                if (permission is null)
                {
                    return RecordAuthorizationDecision.Deny("Action must be Sign or Cancel.",
                        StatusCodes.Status400BadRequest);
                }

                return request.RequireAll(
                    $"CONTRACT_READ_OWN and {permission} permissions are required.",
                    "CONTRACT_READ_OWN", permission);
            }
        }

        private static bool IsCustomerPendingAction(PathString path)
        {
            var segments = path.Value?.Split('/', StringSplitOptions.RemoveEmptyEntries) ?? [];
            return segments.Length == 4
                   && segments[0].Equals("api", StringComparison.OrdinalIgnoreCase)
                   && segments[1].Equals("contract", StringComparison.OrdinalIgnoreCase)
                   && Guid.TryParse(segments[2], out _)
                   && segments[3].Equals("customer-pending-action", StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsInvoicePaymentCreate(PathString path)
        {
            var segments = path.Value?.Split('/', StringSplitOptions.RemoveEmptyEntries) ?? [];
            return segments.Length == 5
                   && segments[0].Equals("api", StringComparison.OrdinalIgnoreCase)
                   && segments[1].Equals("invoice", StringComparison.OrdinalIgnoreCase)
                   && segments[2].Equals("online-payment", StringComparison.OrdinalIgnoreCase)
                   && Guid.TryParse(segments[3], out _)
                   && segments[4].Equals("create", StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsInvoicePaymentStatus(PathString path)
        {
            var segments = path.Value?.Split('/', StringSplitOptions.RemoveEmptyEntries) ?? [];
            return segments.Length == 5
                   && segments[0].Equals("api", StringComparison.OrdinalIgnoreCase)
                   && segments[1].Equals("invoice", StringComparison.OrdinalIgnoreCase)
                   && segments[2].Equals("online-payment", StringComparison.OrdinalIgnoreCase)
                   && segments[3].Equals("status", StringComparison.OrdinalIgnoreCase);
        }

        private static bool StartsWithRoute(PathString path, string route)
        {
            return path.Equals(route, StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments(route, StringComparison.OrdinalIgnoreCase);
        }
    }
}
