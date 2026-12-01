namespace Identity.Interfaces.Credentials
{
    public interface IGoogleIdentityTokenValidator
    {
        Task<GoogleIdentity> ValidateAsync(string idToken, CancellationToken cancellationToken = default);
    }

    public sealed record GoogleIdentity(string GoogleId, string Email);
}
