namespace Payment.Models.Payment
{
    /// <summary>
    ///     Minimal principal mapping for the Contract-owned invoice table. Payment only needs the
    ///     invoice key; keeping this type local avoids taking a project dependency on Contract.
    /// </summary>
    public sealed class PaymentInvoiceReference
    {
        public Guid InvoiceId { get; private set; }
    }
}