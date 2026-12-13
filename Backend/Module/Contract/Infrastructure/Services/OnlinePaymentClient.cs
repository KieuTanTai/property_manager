using System.Net;
using Contract.Interfaces.Services;
using Shared.Persistence.Record.Payment;

namespace Contract.Infrastructure.Services
{
    public sealed class OnlinePaymentClient(HttpClient httpClient, IConfiguration configuration)
        : IOnlinePaymentClient
    {
        private readonly HttpClient _httpClient = httpClient;

        private readonly string _paymentBaseUrl = configuration["ModuleUrls:Payment"]?.TrimEnd('/')
                                                  ?? throw new InvalidOperationException("Configuration 'ModuleUrls:Payment' was not found.");

        public async Task<string> CreatePaymentUrlAsync(Guid invoiceId, Guid accountId, decimal amount,
            string ipAddress, CancellationToken cancellationToken = default)
        {
            using var response = await _httpClient.PostAsJsonAsync(
                $"{_paymentBaseUrl}/api/payment/create-url",
                new
                {
                    InvoiceId = invoiceId, AccountId = accountId, Amount = amount,
                    Description = $"Thanh toan hoa don {invoiceId}"
                }, cancellationToken);
            response.EnsureSuccessStatusCode();
            var result = await response.Content.ReadFromJsonAsync<CreatePaymentResponse>(
                             cancellationToken: cancellationToken)
                         ?? throw new InvalidOperationException("Payment returned an empty create-url response.");
            return result.PaymentUrl
                   ?? throw new InvalidOperationException(
                       "Payment did not return a sandbox payment URL.");
        }

        public async Task<RecordOnlinePaymentReceipt?> GetReceiptRecordAsync(string transactionReference,
            CancellationToken cancellationToken = default)
        {
            using var response = await _httpClient.GetAsync(
                $"{_paymentBaseUrl}/api/payment/receipt/by-txn-ref/{Uri.EscapeDataString(transactionReference)}",
                cancellationToken);
            if (response.StatusCode == HttpStatusCode.Conflict)
            {
                return null;
            }
            if (response.StatusCode == HttpStatusCode.UnprocessableEntity)
            {
                throw new InvalidOperationException("VNPay confirmed that the payment failed.");
            }
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadFromJsonAsync<RecordOnlinePaymentReceipt>(
                cancellationToken: cancellationToken);
        }

        private sealed record CreatePaymentResponse(string? PaymentUrl);
    }
}