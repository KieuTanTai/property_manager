namespace Premise.Interfaces.Services
{
    public interface IChatbotPremiseCacheInvalidator
    {
        Task RemovePremisesAsync(IEnumerable<Guid> premiseIds, CancellationToken cancellationToken = default);
    }
}
