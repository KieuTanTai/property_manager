namespace Shared.Persistence.Record.Payment
{
    /// <summary>Receipt details returned by Payment after a gateway transaction is settled.</summary>
    public sealed record RecordOnlinePaymentReceipt(
        Guid InvoiceId,
        Guid AccountId,
        decimal Amount,
        DateTime PaymentDate,
        string? TransactionReference,
        string? GatewayTransactionNumber,
        string? TransactionInfo,
        string? BankName);
}
