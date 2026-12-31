using Gateway.Authorization;

namespace Gateway.Interfaces.Authorization
{
    public interface IApiPermissionAuthorizer
    {
        Task<AuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request);
    }
}
