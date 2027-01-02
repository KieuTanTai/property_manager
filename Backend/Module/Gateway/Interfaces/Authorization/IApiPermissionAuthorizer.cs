using Gateway.Authorization;
using Gateway.Authorization.Record;

namespace Gateway.Interfaces.Authorization
{
    public interface IApiPermissionAuthorizer
    {
        Task<RecordAuthorizationDecision> AuthorizeAsync(AuthorizationRequestContext request);
    }
}
