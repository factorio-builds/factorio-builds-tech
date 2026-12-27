using FactorioTech.Core.Domain;
using FactorioTech.Core.Services;

namespace FactorioTech.Core;

public sealed class PayloadCache : Dictionary<FactorioApi.BlueprintEnvelope, Payload>
{
    // Leaves a processor to other requests.
    private static readonly int MaxParallelism = Math.Max(Environment.ProcessorCount - 1, 1);

    /// <summary>
    ///     Encodes the envelope and all of its descendants. Compressing them takes most of the time it takes to publish
    ///     a book, and they don't depend on each other.
    /// </summary>
    public async Task EnsureInitializedGraph(FactorioApi.BlueprintEnvelope envelope)
    {
        var missing = SelfAndDescendants(envelope).Where(e => !ContainsKey(e)).ToList();
        var payloads = new Payload[missing.Count];

        await Parallel.ForEachAsync(
            Enumerable.Range(0, missing.Count),
            new ParallelOptions { MaxDegreeOfParallelism = MaxParallelism },
            async (i, _) => payloads[i] = await Encode(missing[i]));

        for (var i = 0; i < missing.Count; i++)
        {
            TryAdd(missing[i], payloads[i]);
        }
    }

    private static IEnumerable<FactorioApi.BlueprintEnvelope> SelfAndDescendants(FactorioApi.BlueprintEnvelope envelope) =>
        (envelope.BlueprintBook?.Blueprints ?? Enumerable.Empty<FactorioApi.BlueprintEnvelope>())
            .SelectMany(SelfAndDescendants)
            .Prepend(envelope);

    private static async Task<Payload> Encode(FactorioApi.BlueprintEnvelope envelope)
    {
        var converter = new BlueprintConverter();
        var encoded = await converter.Encode(envelope);

        return new Payload(
            Hash.Compute(encoded),
            converter.ParseType(envelope.Entity.Item),
            converter.DecodeGameVersion(envelope.Entity.Version),
            encoded);
    }

    /// <summary>
    ///     The same blueprint can be in a book more than once.
    /// </summary>
    public IReadOnlyDictionary<Hash, string> EncodedByHash() =>
        Values.DistinctBy(p => p.Hash).ToDictionary(p => p.Hash, p => p.Encoded);
}