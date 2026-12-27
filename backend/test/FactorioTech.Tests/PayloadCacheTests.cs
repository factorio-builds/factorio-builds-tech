using FactorioTech.Core;
using FactorioTech.Core.Domain;
using FactorioTech.Core.Services;
using FactorioTech.Tests.Helpers;
using FluentAssertions;
using Xunit;

namespace FactorioTech.Tests;

[Trait("Type", "Fast")]
public class PayloadCacheTests
{
    [Fact]
    public async Task ShouldEncodeEveryDescendantInOrder()
    {
        var blueprints = Enumerable.Range(0, 40)
            .Select(i => new FactorioApi.BlueprintEnvelope { Blueprint = UniqueBlueprint.Create($"Blueprint {i}") })
            .ToList();
        var inner = Book("Inner", blueprints.Take(20));
        var outer = Book("Outer", blueprints.Skip(20).Append(inner));
        var known = new Payload(Hash.Compute("known"), PayloadType.Book, new Version(1, 1), "known");
        var payloads = new PayloadCache { { outer, known } };

        await payloads.EnsureInitializedGraph(outer);

        payloads[outer].Should().BeSameAs(known);
        payloads.Keys.Should().Equal(blueprints.Skip(20).Prepend(outer).Append(inner).Concat(blueprints.Take(20)));
        foreach (var envelope in blueprints.Append(inner))
        {
            var encoded = await new BlueprintConverter().Encode(envelope);
            payloads[envelope].Encoded.Should().Be(encoded);
            payloads[envelope].Hash.Should().Be(Hash.Compute(encoded));
        }
    }

    private static FactorioApi.BlueprintEnvelope Book(string label, IEnumerable<FactorioApi.BlueprintEnvelope> blueprints) =>
        new() { BlueprintBook = new FactorioApi.BlueprintBook { Label = label, Blueprints = blueprints.ToList() } };
}
