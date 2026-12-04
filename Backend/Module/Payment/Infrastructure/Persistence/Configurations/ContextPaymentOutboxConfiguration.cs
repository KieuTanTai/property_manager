using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Payment.Models.Payment;

namespace Payment.Infrastructure.Persistence.Configurations
{
    public sealed class ContextPaymentOutboxConfiguration : IEntityTypeConfiguration<PaymentOutboxModel>
    {
        public void Configure(EntityTypeBuilder<PaymentOutboxModel> entity)
        {
            entity.ToTable("payment_outbox");
            entity.HasKey(item => item.PaymentOutboxId);

            entity.Property(item => item.PaymentOutboxId)
                .HasColumnName("payment_outbox_id");

            entity.Property(item => item.PaymentTransactionId)
                .HasColumnName("payment_transaction_id")
                .IsRequired();

            entity.Property(item => item.PaymentInvoiceId)
                .HasColumnName("payment_invoice_id")
                .IsRequired();
            
            entity.Property(item => item.EventType)
                .HasColumnName("event_type")
                .HasMaxLength(50)
                .IsRequired();
            
            entity.Property(item => item.EventPayload)
                .HasColumnName("event_payload")
                .HasColumnType("json")
                .IsRequired();
            
            entity.Property(item => item.ProcessingStatus)
                .HasColumnName("processing_status")
                .HasMaxLength(20)
                .IsRequired();
            
            entity.Property(item => item.AttemptCount)
                .HasColumnName("attempt_count")
                .IsRequired();
            
            entity.Property(item => item.AvailableAt)
                .HasColumnName("available_at")
                .HasColumnType("timestamp")
                .IsRequired();
            
            entity.Property(item => item.ProcessedAt)
                .HasColumnName("processed_at")
                .HasColumnType("timestamp");

            entity.Property(item => item.LastError)
                .HasColumnName("last_error")
                .HasColumnType("text");
            
            entity.Property(item => item.CreatedAt)
                .HasColumnName("created_at")
                .HasColumnType("timestamp")
                .HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            entity.Property(item => item.UpdatedAt)
                .HasColumnName("updated_at")
                .HasColumnType("timestamp")
                .HasDefaultValueSql("CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP");
            
            entity.HasIndex(item => new { item.ProcessingStatus, item.AvailableAt, item.CreatedAt })
                .HasDatabaseName("idx_payment_outbox_poll");
            
            entity.HasIndex(item => new { item.PaymentInvoiceId, item.CreatedAt })
                .HasDatabaseName("idx_payment_outbox_invoice");
            
            entity.HasIndex(item => item.PaymentTransactionId)
                .HasDatabaseName("idx_payment_outbox_transaction");
            
            entity.HasOne<PaymentTransactionModel>().WithMany()
                .HasForeignKey(item => item.PaymentTransactionId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_payment_outbox_transaction");
            
            entity.HasOne<PaymentInvoiceReference>().WithMany()
                .HasForeignKey(item => item.PaymentInvoiceId)
                .HasPrincipalKey(invoice => invoice.InvoiceId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("fk_payment_outbox_invoice");
        }
    }
}