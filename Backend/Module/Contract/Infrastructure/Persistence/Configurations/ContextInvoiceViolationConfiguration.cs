using Contract.Models.Invoice;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Contract.Infrastructure.Persistence.Configurations
{
    public sealed class ContextInvoiceViolationConfiguration : IEntityTypeConfiguration<InvoiceViolationModel>
    {
        public void Configure(EntityTypeBuilder<InvoiceViolationModel> entity)
        {
            entity.ToTable("invoice_violation");
            entity.HasKey(item => item.InvoiceViolationId);

            entity.Property(item => item.InvoiceViolationId)
                .HasColumnName("invoice_violation_id")
                .ValueGeneratedOnAdd();
            entity.Property(item => item.InvoiceId)
                .HasColumnName("invoice_id")
                .IsRequired();
            entity.Property(item => item.ViolationId)
                .HasColumnName("violation_id")
                .IsRequired();
            entity.Property(item => item.Amount)
                .HasColumnName("amount")
                .HasPrecision(18, 2)
                .IsRequired();

            entity.HasIndex(item => item.ViolationId)
                .IsUnique()
                .HasDatabaseName("uk_invoice_violation_violation_id");
            entity.HasOne(item => item.Violation)
                .WithMany()
                .HasForeignKey(item => item.ViolationId)
                .OnDelete(DeleteBehavior.Restrict);
        }
    }
}
