using System.Collections.Concurrent;
using System.Threading.Channels;
using AI.Application.Options;
using AI.Interfaces.IApplication;
using AI.Interfaces.IRepository;
using AI.Models;
using Microsoft.Extensions.Options;
using Shared.Logging;

namespace AI.Application.Services
{
    public sealed class ChatMessageBatcher(
        IServiceScopeFactory scopeFactory,
        IOptions<MessageBatchOptions> options,
        ILogPool logPool) : BackgroundService, IChatMessageBatcher
    {
        private const string Module = "AI";
        private const string Layer = "Application";

        private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
        private readonly ILogPool _logPool = logPool;
        private readonly int _batchSize = Math.Max(1, options.Value.CacheBatch);
        private readonly TimeSpan _idleFlushDelay = TimeSpan.FromSeconds(
            Math.Max(1, options.Value.CacheBatchTimeSeconds));
        private readonly ConcurrentDictionary<string, UserMessageBatch> _userBatches =
            new(StringComparer.Ordinal);
        private readonly Channel<string> _flushQueue = Channel.CreateUnbounded<string>(
            new UnboundedChannelOptions { SingleReader = true, SingleWriter = false });

        public Task EnqueueAsync(string accountId, MessageModel message,
            CancellationToken cancellationToken = default)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var batch = _userBatches.GetOrAdd(accountId, _ => new UserMessageBatch());
            var shouldFlush = false;
            lock (batch.SyncRoot)
            {
                batch.Pending.Add(message);
                batch.LastChangedAt = DateTimeOffset.UtcNow;
                shouldFlush = batch.Pending.Count >= _batchSize;
            }

            if (shouldFlush)
            {
                QueueFlush(accountId, batch);
            }

            return Task.CompletedTask;
        }

        public IReadOnlyList<MessageModel> GetPendingMessages(string accountId, int conversationId)
        {
            if (!_userBatches.TryGetValue(accountId, out var batch))
            {
                return [];
            }

            lock (batch.SyncRoot)
            {
                return
                [
                    .. batch.Flushing.Concat(batch.Pending)
                        .Where(message => message.MessagesConversationId == conversationId)
                ];
            }
        }

        public async Task FlushAsync(string accountId, CancellationToken cancellationToken = default)
        {
            if (_userBatches.TryGetValue(accountId, out var batch))
            {
                await FlushUserAsync(accountId, batch, cancellationToken, throwOnFailure: true);
            }
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            await Task.WhenAll(
                ProcessFlushQueueAsync(stoppingToken),
                FlushIdleBatchesAsync(stoppingToken));
        }

        public override async Task StopAsync(CancellationToken cancellationToken)
        {
            await base.StopAsync(cancellationToken);
            foreach (var accountId in _userBatches.Keys)
            {
                if (!_userBatches.TryGetValue(accountId, out var batch))
                {
                    continue;
                }
                lock (batch.SyncRoot)
                {
                    batch.FlushQueued = false;
                }
                await FlushUserAsync(accountId, batch, cancellationToken);
            }
        }

        private async Task ProcessFlushQueueAsync(CancellationToken cancellationToken)
        {
            await foreach (var accountId in _flushQueue.Reader.ReadAllAsync(cancellationToken))
            {
                if (_userBatches.TryGetValue(accountId, out var batch))
                {
                    await FlushUserAsync(accountId, batch, cancellationToken);
                }
            }
        }

        private async Task FlushIdleBatchesAsync(CancellationToken cancellationToken)
        {
            using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
            while (await timer.WaitForNextTickAsync(cancellationToken))
            {
                var now = DateTimeOffset.UtcNow;
                foreach (var (accountId, batch) in _userBatches)
                {
                    bool isIdle;
                    lock (batch.SyncRoot)
                    {
                        isIdle = batch.Pending.Count > 0
                                 && now - batch.LastChangedAt >= _idleFlushDelay;
                    }
                    if (isIdle)
                    {
                        QueueFlush(accountId, batch);
                    }
                }
            }
        }

        private void QueueFlush(string accountId, UserMessageBatch batch)
        {
            lock (batch.SyncRoot)
            {
                if (batch.FlushQueued || batch.IsFlushing || batch.Pending.Count == 0)
                {
                    return;
                }
                if (batch.RetryAfter is { } retryAfter && DateTimeOffset.UtcNow < retryAfter)
                {
                    return;
                }
                batch.FlushQueued = true;
            }

            if (!_flushQueue.Writer.TryWrite(accountId))
            {
                lock (batch.SyncRoot)
                {
                    batch.FlushQueued = false;
                }
            }
        }

        private async Task FlushUserAsync(string accountId, UserMessageBatch batch,
            CancellationToken cancellationToken, bool throwOnFailure = false)
        {
            await batch.FlushGate.WaitAsync(cancellationToken);
            try
            {
                MessageModel[] messages;
                lock (batch.SyncRoot)
                {
                    batch.FlushQueued = false;
                    if (batch.Pending.Count == 0)
                    {
                        return;
                    }

                    batch.IsFlushing = true;
                    messages = [.. batch.Pending];
                    batch.Pending.Clear();
                    batch.Flushing = messages;
                }

                try
                {
                    await using var scope = _scopeFactory.CreateAsyncScope();
                    var repository = scope.ServiceProvider.GetRequiredService<IChatRepository>();
                    await repository.AddMessagesAsync(messages, cancellationToken);
                    await repository.SaveChangesAsync(cancellationToken);
                    lock (batch.SyncRoot)
                    {
                        batch.Flushing = [];
                        batch.RetryAfter = null;
                    }
                }
                catch (Exception exception)
                {
                    lock (batch.SyncRoot)
                    {
                        batch.Pending.InsertRange(0, messages);
                        batch.Flushing = [];
                        batch.LastChangedAt = DateTimeOffset.UtcNow;
                        batch.RetryAfter = DateTimeOffset.UtcNow.Add(_idleFlushDelay);
                    }
                    _logPool.Add(Module, Layer, "ChatMessageBatcher.cs", nameof(FlushUserAsync), "Error",
                        $"Could not flush a message batch for account {accountId}; messages remain cached.", exception);
                    if (throwOnFailure)
                    {
                        throw;
                    }
                }
                finally
                {
                    bool thresholdReached;
                    lock (batch.SyncRoot)
                    {
                        batch.IsFlushing = false;
                        thresholdReached = batch.Pending.Count >= _batchSize;
                    }
                    if (thresholdReached)
                    {
                        QueueFlush(accountId, batch);
                    }
                }
            }
            finally
            {
                batch.FlushGate.Release();
            }
        }

        private sealed class UserMessageBatch
        {
            public object SyncRoot { get; } = new();
            public SemaphoreSlim FlushGate { get; } = new(1, 1);
            public List<MessageModel> Pending { get; } = [];
            public MessageModel[] Flushing { get; set; } = [];
            public DateTimeOffset LastChangedAt { get; set; } = DateTimeOffset.UtcNow;
            public DateTimeOffset? RetryAfter { get; set; }
            public bool FlushQueued { get; set; }
            public bool IsFlushing { get; set; }
        }
    }
}
