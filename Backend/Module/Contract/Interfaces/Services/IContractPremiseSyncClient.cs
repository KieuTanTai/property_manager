namespace Contract.Interfaces.Services
{
    public interface IContractPremiseSyncClient
    {
        Task<decimal> AssignPremisesAsync(Guid contractId, IReadOnlyCollection<Guid> premiseIds, CancellationToken cancellationToken = default);
        Task SetPremisesStatusAsync(Guid contractId, string status, CancellationToken cancellationToken = default);
        Task ReleasePremisesAsync(
            Guid contractId,
            CancellationToken cancellationToken = default);
    }
}