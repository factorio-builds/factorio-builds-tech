namespace FactorioTech.Core.Services;

/// <summary>
///     Processes large blueprints one at a time. A book with hundreds of blueprints takes more than 100 MB of memory
///     and most of the processors for a second, so a few of them at once would slow down everyone else. Has to be
///     registered as a singleton.
/// </summary>
public class PayloadQueue
{
    /// <summary>
    ///     The length of a blueprint string from which on it has to wait for its turn. Most blueprints are smaller.
    /// </summary>
    public const int LargePayloadLength = 100_000;

    private readonly SemaphoreSlim largePayloads = new(1);

    public async Task<T> Run<T>(string encoded, Func<Task<T>> process, CancellationToken cancellationToken)
    {
        if (encoded.Length < LargePayloadLength)
            return await process();

        await largePayloads.WaitAsync(cancellationToken);
        try
        {
            return await process();
        }
        finally
        {
            largePayloads.Release();
        }
    }
}
