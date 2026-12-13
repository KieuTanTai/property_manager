using System.Data.Common;
using System.Globalization;
using AI.Infrastructure.Persistence.DbContext;
using AI.Interfaces.IRepository;
using AI.Models.Records;
using Microsoft.EntityFrameworkCore;

namespace AI.Infrastructure.Repository
{
    public sealed class PremiseRepository(IDbContextFactory<PremiseDbContext> contextFactory) : IPremiseRepository
    {
        private const int MaxImagesPerPremise = 3;

        private const string AvailablePremiseQuery = """
                                                     SELECT
                                                         p.premise_id,
                                                         p.premise_name,
                                                         p.premise_floor,
                                                         p.premise_position,
                                                         p.premise_area,
                                                         p.premise_base_price,
                                                         l.location_address,
                                                         p.premise_description,
                                                         pm.premise_media_image_url
                                                     FROM premise AS p
                                                     LEFT JOIN location AS l ON l.location_id = p.premise_location_id
                                                     LEFT JOIN premise_media AS pm ON pm.premise_media_premise_id = p.premise_id
                                                     WHERE p.premise_status = @status
                                                     ORDER BY p.premise_id, pm.premise_media_id
                                                     """;

        public async Task<IReadOnlyList<AvailablePremise>> GetAvailableAsync(
            CancellationToken cancellationToken = default)
        {
            await using var dbContext = await contextFactory.CreateDbContextAsync(cancellationToken);
            await dbContext.Database.OpenConnectionAsync(cancellationToken);
            try
            {
                await using var command = dbContext.Database.GetDbConnection().CreateCommand();
                command.CommandText = AvailablePremiseQuery;
                var statusParameter = command.CreateParameter();
                statusParameter.ParameterName = "@status";
                statusParameter.Value = "Available";
                command.Parameters.Add(statusParameter);

                await using var reader = await command.ExecuteReaderAsync(cancellationToken);
                var premises = new Dictionary<Guid, AvailablePremise>();
                while (await reader.ReadAsync(cancellationToken))
                {
                    var premiseId = ReadGuid(reader, 0);
                    var image = reader.IsDBNull(8) ? null : reader.GetString(8);
                    if (premises.TryGetValue(premiseId, out var existing))
                    {
                        if (image is not null && existing.Media.Count < MaxImagesPerPremise)
                        {
                            premises[premiseId] = existing with { Media = [.. existing.Media, image] };
                        }
                        continue;
                    }

                    var images = image is null ? Array.Empty<string>() : [image];
                    premises.Add(premiseId, new AvailablePremise(
                        premiseId,
                        reader.GetString(1),
                        reader.GetInt32(2),
                        reader.GetInt32(3),
                        reader.GetString(4),
                        reader.GetDecimal(5),
                        ReadNullableString(reader, 6),
                        ReadNullableString(reader, 7),
                        images));
                }

                return [.. premises.Values];
            }
            finally
            {
                await dbContext.Database.CloseConnectionAsync();
            }
        }

        private static Guid ReadGuid(DbDataReader reader, int ordinal)
        {
            var value = reader.GetValue(ordinal);
            return value switch
            {
                Guid guid => guid,
                byte[] { Length: 16 } bytes => new Guid(bytes),
                _ => Guid.Parse(Convert.ToString(value, CultureInfo.InvariantCulture)!)
            };
        }

        private static string? ReadNullableString(DbDataReader reader, int ordinal) =>
            reader.IsDBNull(ordinal) ? null : Convert.ToString(reader.GetValue(ordinal), CultureInfo.InvariantCulture);
    }
}
