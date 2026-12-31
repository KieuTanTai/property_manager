using AI.Interfaces.Services.Records;

namespace AI.Interfaces.Services
{
    public interface IPremiseConsultationService
    {
        Task<(string Answer, IReadOnlyList<RetrievalHit> Hits)> AnswerAsync(string question,
            IReadOnlyList<(string Role, string Content)> history, CancellationToken cancellationToken = default);

        Task RemovePremisesFromCacheAsync(IEnumerable<string> premiseIds,
            CancellationToken cancellationToken = default);
    }
}
