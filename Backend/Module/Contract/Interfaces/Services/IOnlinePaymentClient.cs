using Shared.Persistence.Record.Payment;

namespace Contract.Interfaces.Services
{
    public interface IOnlinePaymentClient
    {
        Task<string> CreatePaymentUrlAsync(Guid invoiceId, Guid accountId, decimal amount,
            string ipAddress, CancellationToken cancellationToken = default);

        Task<RecordOnlinePaymentReceipt?> GetReceiptRecordAsync(string transactionReference,
            CancellationToken cancellationToken = default);
    }
}
