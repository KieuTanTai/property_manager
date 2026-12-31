using AI.Models.Records;

namespace AI.Interfaces.IRepository
{
    public interface IPremiseRepository
    {
        Task<IReadOnlyList<AvailablePremise>> GetAvailableAsync(CancellationToken cancellationToken = default);
    }
}
