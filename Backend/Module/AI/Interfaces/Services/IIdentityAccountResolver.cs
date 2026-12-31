using AI.Interfaces.Services.Records;

namespace AI.Interfaces.Services
{
    public interface IIdentityAccountResolver
    {
        Task<AccountResolution> ResolveAsync(string? authorizationHeader,
            CancellationToken cancellationToken = default);
    }
}
