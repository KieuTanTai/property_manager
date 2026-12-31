using System.Data;
using Contract.Infrastructure.Persistence.DbContext;
using Contract.Interfaces.IApplication;
using Contract.Interfaces.Services;
using Contract.Models.Invoice;
using Contract.Utils.Enum;
using Microsoft.EntityFrameworkCore;
using Shared.Enum;
using Shared.Messaging;

namespace Contract.Application
{
    public sealed class OnlinePaymentApplication(
        ContractDbContext dbContext,
        IOnlinePaymentClient paymentClient,
        IRabbitMqPublisher rabbitPublisher) : IOnlinePaymentApplication
    {
        private readonly ContractDbContext _db = dbContext;

        private readonly IOnlinePaymentClient _paymentClient = paymentClient;

        private readonly IRabbitMqPublisher _rabbit = rabbitPublisher;

        public async Task<string> CreatePaymentUrlAsync(Guid invoiceId, Guid accountId,
            string ipAddress, CancellationToken cancellationToken = default)
        {
            if (invoiceId == Guid.Empty || accountId == Guid.Empty)
            {
                throw new ArgumentException("Invoice id and account id are required.");
            }

            var invoice = await _db.MonthlyInvoices.AsNoTracking()
                              .SingleOrDefaultAsync(x => x.InvoiceId == invoiceId, cancellationToken)
                          ?? throw new KeyNotFoundException("Invoice was not found.");
            var contract = await _db.Contracts.AsNoTracking()
                               .SingleOrDefaultAsync(x => x.ContractId == invoice.InvoiceContractId, cancellationToken)
                           ?? throw new KeyNotFoundException("Invoice contract was not found.");
            if (contract.ContractAccountId != accountId)
            {
                throw new UnauthorizedAccessException("Only the contract holder can pay this invoice.");
            }
            if (invoice.InvoiceStatus == EInvoiceStatus.Paid)
            {
                throw new InvalidOperationException("Invoice is already paid.");
            }
            if (invoice.InvoiceTotalAmount is null or <= 0)
            {
                throw new InvalidOperationException("Invoice does not have a payable amount.");
            }

            // The browser leaves Contract for VNPay here, so no database transaction can remain
            // open while the payer is completing the hosted checkout.
            return await _paymentClient.CreatePaymentUrlAsync(invoiceId, accountId,
                invoice.InvoiceTotalAmount.Value, ipAddress, cancellationToken);
        }

        public Task<bool> CompletePaymentFromCallbackAsync(string transactionReference,
            CancellationToken cancellationToken = default)
        {
            return CompletePaymentAsync(transactionReference, null, cancellationToken);
        }

        public Task<bool> CompletePaymentForAccountAsync(string transactionReference, Guid accountId,
            CancellationToken cancellationToken = default)
        {
            return accountId == Guid.Empty ? throw new ArgumentException("Authenticated account id is required.", nameof(accountId)) : CompletePaymentAsync(transactionReference, accountId, cancellationToken);
        }

        private async Task<bool> CompletePaymentAsync(string transactionReference, Guid? authenticatedAccountId,
            CancellationToken cancellationToken = default)
        {
            var payment = await _paymentClient.GetReceiptRecordAsync(transactionReference,
                cancellationToken);
            if (payment is null)
            {
                return false; // Payment service has not exposed a successful settlement.
            }
            if (authenticatedAccountId is not null && payment.AccountId != authenticatedAccountId.Value)
            {
                throw new UnauthorizedAccessException("This payment belongs to another account.");
            }

            await using var transaction = await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);
            try
            {
                var invoice = await _db.MonthlyInvoices.SingleOrDefaultAsync(
                                  x => x.InvoiceId == payment.InvoiceId, cancellationToken)
                              ?? throw new KeyNotFoundException("Payment references an unknown invoice.");

                var existingReceipt = await _db.Receipts.SingleOrDefaultAsync(
                    x => x.ReceiptInvoiceId == invoice.InvoiceId, cancellationToken);
                if (existingReceipt is not null)
                {
                    await transaction.CommitAsync(cancellationToken);
                    return true; // Idempotent browser refresh/retry.
                }

                if (invoice.InvoiceStatus == EInvoiceStatus.Paid)
                {
                    throw new InvalidOperationException("Invoice is paid but has no receipt.");
                }
                if (invoice.InvoiceTotalAmount != payment.Amount)
                {
                    throw new InvalidOperationException("Payment amount does not match invoice amount.");
                }

                invoice.SetStatus(EInvoiceStatus.Paid);
                invoice.SetPaymentDate(payment.PaymentDate);
                var invoiceViolations = await _db.InvoiceViolations
                    .Where(link => link.InvoiceId == invoice.InvoiceId)
                    .Select(link => link.Violation!)
                    .ToListAsync(cancellationToken);
                foreach (var violation in invoiceViolations)
                    violation.SetViolationIsResolved(true);
                var receipt = new ReceiptModel(payment.InvoiceId, payment.AccountId, payment.Amount);
                receipt.SetPaymentMethod(EReceiptPaymentMethod.VnPay);
                receipt.SetPaymentDate(payment.PaymentDate);
                receipt.SetTransactionReference(payment.TransactionReference);
                receipt.SetGatewayTransactionNumber(payment.GatewayTransactionNumber);
                receipt.SetTransactionInfo(payment.TransactionInfo);
                receipt.SetBankName(payment.BankName);
                await _db.Receipts.AddAsync(receipt, cancellationToken);
                await _db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                var eventId = $"{payment.InvoiceId}:{payment.TransactionReference}";
                try
                {
                    _rabbit.Publish("tickets.events", "invoice.payment.succeeded", new
                    {
                        invoiceId = payment.InvoiceId, accountId = payment.AccountId,
                        amount = payment.Amount, paymentDate = payment.PaymentDate,
                        transactionReference = payment.TransactionReference,
                        gatewayTransactionNumber = payment.GatewayTransactionNumber,
                        transactionInfo = payment.TransactionInfo, bankName = payment.BankName
                    }, eventId);
                }
                catch
                {
                    /* Persistence is committed; messaging failures must not fail the payment callback. */
                }
                return true;
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }
    }
}
