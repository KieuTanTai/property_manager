using Microsoft.EntityFrameworkCore;

namespace AI.Infrastructure.Persistence.DbContext
{
    public sealed class PremiseDbContext(DbContextOptions<PremiseDbContext> options)
        : Microsoft.EntityFrameworkCore.DbContext(options)
    {
        private const string ReadOnlyMessage = "The Premise database context is read-only.";

        public override int SaveChanges() => throw new NotSupportedException(ReadOnlyMessage);

        public override int SaveChanges(bool acceptAllChangesOnSuccess) =>
            throw new NotSupportedException(ReadOnlyMessage);

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) =>
            throw new NotSupportedException(ReadOnlyMessage);

        public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess,
            CancellationToken cancellationToken = default) =>
            throw new NotSupportedException(ReadOnlyMessage);
    }
}
