namespace Contract.Interfaces.IApplication
{
    public interface IOnlinePaymentApplication
    {
        Task<string> CreatePaymentUrlAsync(Guid invoiceId, Guid accountId, string ipAddress,
            CancellationToken cancellationToken = default);

        Task<bool> CompletePaymentFromCallbackAsync(string transactionReference,
            CancellationToken cancellationToken = default);

        Task<bool> CompletePaymentForAccountAsync(string transactionReference, Guid accountId,
            CancellationToken cancellationToken = default);
    }
}
