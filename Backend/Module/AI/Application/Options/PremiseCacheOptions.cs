namespace AI.Application.Options
{
    public sealed class PremiseCacheOptions
    {
        public const string SectionName = "PremiseCache";

        public int DurationSeconds { get; set; } = 60;
    }
}
