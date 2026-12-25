using Azure.Storage.Blobs;
using FactorioTech.Core.Domain;
using System.Collections.Concurrent;

namespace FactorioTech.Core.Services;

/// <summary>
///     Lets concurrent requests for the same rendering share the work, and limits how many renderings are
///     created at the same time. Has to be registered as a singleton.
/// </summary>
public class RenderingQueue
{
    private readonly ConcurrentDictionary<Hash, Lazy<Task<BlobClient?>>> pending = new();
    private readonly SemaphoreSlim requests = new(AppConfig.Rendering.MaxConcurrentRequests);
    private readonly SemaphoreSlim processing = new(AppConfig.Rendering.MaxConcurrentProcessing);

    /// <summary>
    ///     Runs <paramref name="create" />, or waits for the call that is already running for this hash.
    ///     It uses the scoped services of the request that started it, so callers must await the result
    ///     even when their client is gone.
    /// </summary>
    public Task<BlobClient?> Run(Hash hash, Func<Task<BlobClient?>> create) =>
        pending.GetOrAdd(hash, _ => new Lazy<Task<BlobClient?>>(async () =>
        {
            try
            {
                return await create();
            }
            finally
            {
                pending.TryRemove(hash, out var _);
            }
        })).Value;

    /// <summary>
    ///     Waits until the renderer may be called. Dispose the result to let the next one start.
    /// </summary>
    public Task<IDisposable> EnterRequest(CancellationToken cancellationToken) => Enter(requests, cancellationToken);

    /// <summary>
    ///     Waits until an image may be processed. Dispose the result to let the next one start.
    /// </summary>
    public Task<IDisposable> EnterProcessing(CancellationToken cancellationToken) => Enter(processing, cancellationToken);

    private static async Task<IDisposable> Enter(SemaphoreSlim slots, CancellationToken cancellationToken)
    {
        await slots.WaitAsync(cancellationToken);
        return new Slot(slots);
    }

    private sealed class Slot : IDisposable
    {
        private readonly SemaphoreSlim slots;

        public Slot(SemaphoreSlim slots) => this.slots = slots;

        public void Dispose() => slots.Release();
    }
}
