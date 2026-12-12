using System.ComponentModel.DataAnnotations;

namespace Premise.Presentation.Record.Premise
{
    public sealed record RecordContractPremiseSyncRequest(
        [Required] Guid ContractId,
        [Required, MinLength(1)] IReadOnlyCollection<Guid> PremiseIds);
}
