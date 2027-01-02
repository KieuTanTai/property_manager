using Gateway.Authorization;
using Gateway.Authorization.Record;

namespace Gateway.Interfaces.Authorization
{
    public interface IApiPermissionRule
    {
        bool Matches(HttpContext context);

        Task<RecordAuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request);
    }
}
