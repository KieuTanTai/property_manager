namespace Gateway.Authorization
{
    public static class PublicEndpointPolicy
    {
        public static bool IsPublic(string method, PathString path)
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
                   || path.Equals("/api/invoice/payment-result", StringComparison.OrdinalIgnoreCase)
                   || path.Equals("/api/invoice/online-payment/return", StringComparison.OrdinalIgnoreCase)
                   || IsPublicPremiseRead(path);
        }

        private static bool IsPublicPremiseRead(PathString path)
        {
            if (path.Equals("/api/premise", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/location", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            var segments = path.Value?.Split('/', StringSplitOptions.RemoveEmptyEntries) ?? [];
            return segments.Length == 4
                   && segments[0].Equals("api", StringComparison.OrdinalIgnoreCase)
                   && segments[1].Equals("premise", StringComparison.OrdinalIgnoreCase)
                   && Guid.TryParse(segments[2], out _)
                   && segments[3].Equals("images", StringComparison.OrdinalIgnoreCase);
        }
    }
}
