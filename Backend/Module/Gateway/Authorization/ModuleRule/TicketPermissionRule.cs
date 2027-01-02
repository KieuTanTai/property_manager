using System.Text.Json;
using Gateway.Authorization.Record;
using Gateway.Interfaces.Authorization;

namespace Gateway.Authorization.ModuleRule
{
    public sealed class TicketPermissionRule : IApiPermissionRule
    {
        private const string TicketRoute = "/api/ticket";

        private const string TicketMediaRoute = "/api/ticketmedia";

        private const string TicketMediaAliasRoute = "/api/ticket-medias";

        public bool Matches(HttpContext context)
        {
            var path = context.Request.Path;
            return path.StartsWithSegments(TicketRoute, StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments(TicketMediaRoute, StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments(TicketMediaAliasRoute, StringComparison.OrdinalIgnoreCase);
        }

        public async Task<RecordAuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request)
        {
            var context = request.HttpContext;
            var path = context.Request.Path;
            var method = context.Request.Method;

            if (IsTicketMediaPath(path))
            {
                return AuthorizeTicketMedia(request, method);
            }

            if (HttpMethods.IsPost(method) && IsCustomerContractEndRequest(path))
            {
                return request.HasPermission("CONTRACT_READ_OWN")
                       && request.HasPermission("TICKET_CREATE")
                    ? RecordAuthorizationDecision.Allow
                    : RecordAuthorizationDecision.Deny(
                        "Customer contract access is required to request contract cancellation or termination.");
            }

            if (HttpMethods.IsPost(method) && IsTicketCreationPath(path))
            {
                return await AuthorizeTicketCreationAsync(request);
            }

            if (RequestHttpMethods.IsRead(method))
            {
                return AuthorizeTicketRead(request, path);
            }

            if (HttpMethods.IsPut(method) || HttpMethods.IsPatch(method) || HttpMethods.IsDelete(method))
            {
                return request.RequireAny(
                    "TICKET_REQUEST_HANDLE permission is required to update tickets.",
                    "TICKET_REQUEST_HANDLE");
            }

            return RecordAuthorizationDecision.Allow;
        }

        private static RecordAuthorizationDecision AuthorizeTicketMedia(AuthorizationRequestContext request,
            string method)
        {
            if (RequestHttpMethods.IsRead(method))
            {
                return request.RequireAny("TICKET_READ_LIST permission is required to read ticket media.",
                    "TICKET_READ_LIST");
            }

            if (HttpMethods.IsPost(method))
            {
                return request.RequireAny("TICKET_CREATE permission is required to add ticket media.",
                    "TICKET_CREATE");
            }

            if (HttpMethods.IsPut(method) || HttpMethods.IsPatch(method) || HttpMethods.IsDelete(method))
            {
                return request.RequireAny("TICKET_REQUEST_HANDLE permission is required to change ticket media.",
                    "TICKET_REQUEST_HANDLE");
            }

            return RecordAuthorizationDecision.Allow;
        }

        private static RecordAuthorizationDecision AuthorizeTicketRead(AuthorizationRequestContext request,
            PathString path)
        {
            var accountId = AuthorizationRequestContext.GetAccountIdFromPath(path, "/api/ticket/by-account/");
            if (accountId is not null
                && request.IsAuthenticatedAccount(accountId)
                && request.HasPermission("TICKET_READ_OWN"))
            {
                return RecordAuthorizationDecision.Allow;
            }

            return request.RequireAny(
                "TICKET_READ_LIST permission is required for this ticket query.",
                "TICKET_READ_LIST");
        }

        private static async Task<RecordAuthorizationDecision> AuthorizeTicketCreationAsync(
            AuthorizationRequestContext request)
        {
            if (!request.HasPermission("TICKET_CREATE"))
            {
                return RecordAuthorizationDecision.Deny("TICKET_CREATE permission is required.");
            }

            var document = await RequestBodyReader.ReadJsonAsync(request.HttpContext.Request);
            if (document is null)
            {
                return RecordAuthorizationDecision.Deny("Ticket request body must be valid JSON.",
                    StatusCodes.Status400BadRequest);
            }

            using (document)
            {
                if (ContainsViolationTicket(document.RootElement)
                    && !request.HasPermission("TICKET_VIOLATION_CREATE"))
                {
                    return RecordAuthorizationDecision.Deny("TICKET_VIOLATION_CREATE permission is required.");
                }

                if (request.HasPermission("TICKET_REQUEST_HANDLE")
                    || TargetsOnlyAuthenticatedAccount(document.RootElement, request.AccountId))
                {
                    return RecordAuthorizationDecision.Allow;
                }
            }

            return RecordAuthorizationDecision.Deny(
                "TICKET_REQUEST_HANDLE is required to create tickets for another account.");
        }

        private static bool ContainsViolationTicket(JsonElement requestBody)
        {
            return requestBody.ValueKind switch
            {
                JsonValueKind.Object => IsViolationTicket(requestBody),
                JsonValueKind.Array => requestBody.EnumerateArray().Any(IsViolationTicket),
                _ => false
            };
        }

        private static bool IsViolationTicket(JsonElement ticket)
        {
            if (ticket.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            return (from property in ticket.EnumerateObject()
                where property.Name.Equals("type", StringComparison.OrdinalIgnoreCase)
                select property.Value.ValueKind switch
                {
                    JsonValueKind.String => string.Equals(property.Value.GetString(), "Violation", StringComparison.OrdinalIgnoreCase),
                    JsonValueKind.Number => property.Value.TryGetInt32(out var type) && type == 2,
                    _ => false
                }).FirstOrDefault();
        }

        private static bool TargetsOnlyAuthenticatedAccount(JsonElement requestBody, Guid accountId)
        {
            if (requestBody.ValueKind == JsonValueKind.Object)
            {
                return IsAuthenticatedAccount(requestBody, accountId);
            }

            return requestBody.ValueKind == JsonValueKind.Array
                   && requestBody.GetArrayLength() > 0
                   && requestBody.EnumerateArray().All(item => IsAuthenticatedAccount(item, accountId));
        }

        private static bool IsAuthenticatedAccount(JsonElement ticket, Guid accountId)
        {
            return ticket.ValueKind == JsonValueKind.Object
                   && RequestBodyReader.TryGetStringProperty(ticket, "accountId", out var value)
                   && Guid.TryParse(value, out var ticketAccountId)
                   && ticketAccountId == accountId;
        }

        private static bool IsTicketCreationPath(PathString path)
        {
            return path.Equals(TicketRoute, StringComparison.OrdinalIgnoreCase)
                   || path.Equals($"{TicketRoute}/batch", StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsCustomerContractEndRequest(PathString path)
        {
            return path.Equals($"{TicketRoute}/customer-contract-end-request",
                StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsTicketMediaPath(PathString path)
        {
            return path.StartsWithSegments(TicketMediaRoute, StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments(TicketMediaAliasRoute, StringComparison.OrdinalIgnoreCase);
        }
    }
}
