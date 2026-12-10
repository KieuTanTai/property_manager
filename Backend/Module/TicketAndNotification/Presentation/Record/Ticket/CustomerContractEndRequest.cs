namespace TicketAndNotification.Presentation.Record.Ticket
{
    public sealed record CustomerContractEndRequest(Guid ContractId, string Action, string? Message);
}
