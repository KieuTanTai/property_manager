namespace Identity.Interfaces.Credentials
{
    public interface IGoogleIdentityTokenValidator
    {
        Task<GoogleIdentity> ValidateAsync(string idToken, CancellationToken cancellationToken = default);
    }
}
