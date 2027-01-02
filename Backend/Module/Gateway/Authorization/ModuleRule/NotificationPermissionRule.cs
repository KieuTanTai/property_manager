using Gateway.Authorization.Record;
using Gateway.Interfaces.Authorization;

namespace Gateway.Authorization.ModuleRule
{
    public sealed class NotificationPermissionRule : IApiPermissionRule
    {
        private const string NotificationsRoute = "/api/notifications";

        private const string RecipientsRoute = "/api/notification-recipients";

        public bool Matches(HttpContext context)
        {
            var path = context.Request.Path;
            return path.StartsWithSegments(NotificationsRoute, StringComparison.OrdinalIgnoreCase)
                   || path.StartsWithSegments(RecipientsRoute, StringComparison.OrdinalIgnoreCase);
        }

        public Task<RecordAuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request)
        {
            var path = request.HttpContext.Request.Path;
            var method = request.HttpContext.Request.Method;

            return Task.FromResult(path.StartsWithSegments(NotificationsRoute, StringComparison.OrdinalIgnoreCase) ? AuthorizeNotifications(request, method, path) : AuthorizeRecipients(request, method, path));
        }

        private static RecordAuthorizationDecision AuthorizeNotifications(AuthorizationRequestContext request,
            string method, PathString path)
        {
            if (RequestHttpMethods.IsRead(method))
            {
                var accountId = AuthorizationRequestContext.GetAccountIdFromPath(path,
                    $"{NotificationsRoute}/by-recipient/");
                if (accountId is not null
                    && request.IsAuthenticatedAccount(accountId)
                    && request.HasPermission("NOTIFICATION_READ_OWN"))
                {
                    return RecordAuthorizationDecision.Allow;
                }

                return request.RequireAny(
                    "NOTIFICATION_READ_LIST permission is required for this notification query.",
                    "NOTIFICATION_READ_LIST");
            }

            if (HttpMethods.IsPost(method))
            {
                return request.RequireAny("NOTIFICATION_CREATE permission is required.",
                    "NOTIFICATION_CREATE");
            }

            if (HttpMethods.IsPut(method))
            {
                return request.RequireAny("NOTIFICATION_UPDATE permission is required to modify notifications.",
                    "NOTIFICATION_UPDATE");
            }

            if (HttpMethods.IsDelete(method))
            {
                return request.RequireAny("NOTIFICATION_DELETE_HARD permission is required to delete notifications.",
                    "NOTIFICATION_DELETE_HARD");
            }

            return RecordAuthorizationDecision.Allow;
        }

        private static RecordAuthorizationDecision AuthorizeRecipients(AuthorizationRequestContext request,
            string method, PathString path)
        {
            if (RequestHttpMethods.IsRead(method))
            {
                var accountId = AuthorizationRequestContext.GetAccountIdFromPath(path,
                    $"{RecipientsRoute}/by-account/");
                if (accountId is not null
                    && request.IsAuthenticatedAccount(accountId)
                    && request.HasPermission("NOTIFICATION_READ_OWN"))
                {
                    return RecordAuthorizationDecision.Allow;
                }

                return request.RequireAny(
                    "NOTIFICATION_READ_LIST permission is required for this notification recipient query.",
                    "NOTIFICATION_READ_LIST");
            }

            if (HttpMethods.IsPost(method))
            {
                return request.RequireAny("NOTIFICATION_CREATE permission is required to assign recipients.",
                    "NOTIFICATION_CREATE");
            }

            return RecordAuthorizationDecision.Allow;
        }
    }
}
