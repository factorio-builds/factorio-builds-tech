using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using FactorioTech.Core.Data;
using FactorioTech.Core.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Text.Json;

namespace FactorioTech.Core.Services;

/// <summary>
///     Payloads are immutable, but decoding a large book and encoding all of its children to learn their hashes
///     takes seconds. The result is kept in blob storage, next to the renderings. Storage is never required:
///     the graph is computed from the payload when it can't be read.
/// </summary>
[AutoConstructor]
public partial class PayloadGraphService
{
    private static readonly TimeSpan StorageTimeout = TimeSpan.FromSeconds(2);

    // a large book takes hundreds of megabytes while it is decoded and its children are encoded
    private static readonly SemaphoreSlim ComputeLock = new(1);

    private readonly ILogger<PayloadGraphService> logger;
    private readonly AppDbContext dbContext;
    private readonly BlueprintConverter blueprintConverter;
    private readonly BlobServiceClient blobServiceClient;

    /// <summary>
    ///     Get the graph of a payload, without the encoded strings of its descendants.
    /// </summary>
    public Task<PayloadGraph> GetGraph(Payload payload) =>
        GetGraph(payload.Hash, () => Task.FromResult(payload));

    /// <summary>
    ///     Get the graph of an existing payload, without the encoded strings of its descendants. The payload, which
    ///     can be several megabytes, is only loaded from the database when its graph isn't stored.
    /// </summary>
    public Task<PayloadGraph> GetGraph(Hash hash) =>
        GetGraph(hash, () => dbContext.Payloads.AsNoTracking().FirstAsync(p => p.Hash == hash));

    private async Task<PayloadGraph> GetGraph(Hash hash, Func<Task<Payload>> loadPayload)
    {
        var (stored, isAvailable) = await TryLoad(hash);
        if (stored != null)
            return stored;

        await ComputeLock.WaitAsync();
        try
        {
            if (isAvailable)
            {
                // another request may have stored it in the meantime
                (stored, isAvailable) = await TryLoad(hash);
                if (stored != null)
                    return stored;
            }

            var (graph, _) = await Compute(await loadPayload());
            if (isAvailable)
                await Save(graph);

            return graph;
        }
        finally
        {
            ComputeLock.Release();
        }
    }

    /// <summary>
    ///     Get the graph of a payload and the encoded strings of the payload and all of its descendants.
    /// </summary>
    public async Task<(PayloadGraph Graph, IReadOnlyDictionary<Hash, string> EncodedByHash)> GetGraphWithEncoded(Payload payload)
    {
        var graph = await GetGraph(payload);
        var hashes = graph.Descendants().Select(p => p.Hash).Distinct().ToList();
        var encodedByHash = await dbContext.Payloads.AsNoTracking()
            .Where(p => hashes.Contains(p.Hash))
            .Select(p => new { p.Hash, p.Encoded })
            .ToDictionaryAsync(p => p.Hash, p => p.Encoded);

        if (encodedByHash.Count == hashes.Count)
        {
            encodedByHash[payload.Hash] = payload.Encoded;
            return (graph, encodedByHash);
        }

        logger.LogWarning("{Missing} of {Total} descendants of payload {Hash} are not in the database",
            hashes.Count - encodedByHash.Count, hashes.Count, payload.Hash);

        await ComputeLock.WaitAsync();
        try
        {
            var (computed, payloads) = await Compute(payload);
            return (computed, payloads.EncodedByHash());
        }
        finally
        {
            ComputeLock.Release();
        }
    }

    /// <summary>
    ///     Store a graph. Failures are logged only, because the graph can be computed at any time.
    /// </summary>
    public async Task Save(PayloadGraph graph)
    {
        using var timeout = new CancellationTokenSource(StorageTimeout);
        try
        {
            await blobServiceClient.GetBlobContainerClient(AppConfig.StorageContainers.Data)
                .CreateIfNotExistsAsync(PublicAccessType.Blob, cancellationToken: timeout.Token);
            await GetBlobClient(graph.Hash).UploadAsync(BinaryData.FromString(graph.ToJson()), true, timeout.Token);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to store the graph of payload {Hash}", graph.Hash);
        }
    }

    private async Task<(PayloadGraph? Graph, bool IsAvailable)> TryLoad(Hash hash)
    {
        using var timeout = new CancellationTokenSource(StorageTimeout);
        try
        {
            var blob = await GetBlobClient(hash).DownloadContentAsync(timeout.Token);
            return (PayloadGraph.Parse(blob.Value.Content), true);
        }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            return (null, true);
        }
        catch (JsonException ex)
        {
            logger.LogWarning(ex, "The stored graph of payload {Hash} is invalid and will be replaced", hash);
            return (null, true);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Failed to load the graph of payload {Hash}", hash);
            return (null, false);
        }
    }

    private async Task<(PayloadGraph Graph, PayloadCache Payloads)> Compute(Payload payload)
    {
        var envelope = await blueprintConverter.Decode(payload.Encoded);
        var payloads = new PayloadCache();
        payloads.TryAdd(envelope, payload);
        await payloads.EnsureInitializedGraph(envelope);

        return (PayloadGraph.Create(envelope, payloads), payloads);
    }

    private BlobClient GetBlobClient(Hash hash) =>
        blobServiceClient.GetBlobContainerClient(AppConfig.StorageContainers.Data).GetBlobClient(GetBlobPath(hash));

    public static string GetBlobPath(Hash hash) => $"payload-graphs/v{PayloadGraph.FormatVersion}/{hash}.json";
}
