namespace AI.Application.Options
{
    public sealed class MessageBatchOptions
    {
        public int CacheBatch { get; set; } = 30;
        public int CacheBatchTimeSeconds { get; set; } = 60;
    }
}
