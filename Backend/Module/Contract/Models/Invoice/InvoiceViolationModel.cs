using Contract.Models.Contract;

namespace Contract.Models.Invoice
{
    public sealed class InvoiceViolationModel
    {
        public InvoiceViolationModel(Guid invoiceId, Guid violationId, decimal amount)
        {
            InvoiceId = invoiceId;
            ViolationId = violationId;
            Amount = amount;
        }

        public InvoiceViolationModel() { }

        public Guid InvoiceViolationId { get; init; }
        public Guid InvoiceId { get; private set; }
        public Guid ViolationId { get; private set; }
        public decimal Amount { get; private set; }
        public ContractViolationModel? Violation { get; private set; }

        public void SetAmount(decimal amount)
        {
            Amount = amount;
        }
    }
}
