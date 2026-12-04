using System.ComponentModel.DataAnnotations;

namespace Payment.Models.Payment
{
    public sealed class PaymentOutboxModel
    {
        public Guid PaymentOutboxId { get; private set; }
        public Guid PaymentTransactionId { get; private set; }
        public Guid PaymentInvoiceId { get; private set; }

        [MaxLength(50)]
        public string EventType { get; private set; } = string.Empty;

        [MaxLength(255)]
        public string EventPayload { get; private set; } = "{}";

        [MaxLength(20)]
        public string ProcessingStatus { get; private set; } = "pending";

        public uint AttemptCount { get; private set; }
        public DateTime AvailableAt { get; private set; } = DateTime.UtcNow;
        public DateTime? ProcessedAt { get; private set; }
        
        [MaxLength(255)]
        public string? LastError { get; private set; }
        public DateTime CreatedAt { get; private set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; private set; } = DateTime.UtcNow;

        private PaymentOutboxModel() { }

        public PaymentOutboxModel(Guid paymentTransactionId, Guid paymentInvoiceId,
            string eventType, string eventPayload)
        {
            PaymentTransactionId = paymentTransactionId;
            PaymentInvoiceId = paymentInvoiceId;
            EventType = eventType;
            EventPayload = eventPayload;
        }
    }
}
