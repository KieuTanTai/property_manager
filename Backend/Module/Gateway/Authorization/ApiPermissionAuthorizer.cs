using Gateway.Interfaces.Authorization;

namespace Gateway.Authorization
{
    public sealed class ApiPermissionAuthorizer(IEnumerable<IApiPermissionRule> rules)
        : IApiPermissionAuthorizer
    {
        private readonly IReadOnlyList<IApiPermissionRule> _rules = [.. rules];

        public async Task<AuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request)
        {
            foreach (var rule in _rules)
            {
                if (rule.Matches(request.HttpContext))
                {
                    return await rule.AuthorizeAsync(request);
                }
            }

            return AuthorizationDecision.Allow;
        }
    }
}
