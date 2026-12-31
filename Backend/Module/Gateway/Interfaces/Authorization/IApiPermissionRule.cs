using Gateway.Authorization;

namespace Gateway.Interfaces.Authorization
{
    public interface IApiPermissionRule
    {
        bool Matches(HttpContext context);

        Task<AuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request);
    }
}
