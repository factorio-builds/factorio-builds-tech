using FactorioTech.Core;
using FluentAssertions;
using Xunit;

namespace FactorioTech.Tests;

public class PayloadGraphFormatTests
{
    private const string ExpectedJson =
        @"{""Hash"":""63e9ee61ad01d1f697e87a9497c968ac"",""Type"":1,""GameVersion"":""1.0.0.0"",""Label"":""Book"",""Icons"":[],""Children"":[{""Hash"":""4dfcb37ed965114e136790d34f28dca1"",""Type"":0,""GameVersion"":""1.0.0.0"",""Description"":""Child"",""Icons"":[{""Type"":1,""Name"":""pipe""},{""Type"":0,""Name"":""signal-A""}],""Entities"":{""inserter"":2,""pipe"":1},""Tiles"":{""concrete"":1}}]}";

    [Fact]
    [Trait("Type", "Fast")]
    public async Task StoredFormat_ShouldOnlyChange_WithANewVersion()
    {
        var envelope = new FactorioApi.BlueprintEnvelope
        {
            BlueprintBook = new FactorioApi.BlueprintBook
            {
                Label = "Book",
                Version = 281474976710656,
                Blueprints = new[]
                {
                    new FactorioApi.BlueprintEnvelope
                    {
                        Blueprint = new FactorioApi.Blueprint
                        {
                            Description = "Child",
                            Version = 281474976710656,
                            Icons = new[]
                            {
                                new FactorioApi.Icon { Index = 2, Signal = new FactorioApi.SignalId { Type = "virtual", Name = "signal-A" } },
                                new FactorioApi.Icon { Index = 1, Signal = new FactorioApi.SignalId { Name = "pipe" } },
                            },
                            Entities = new[] { "pipe", "Inserter", "Inserter" }.Select(name => new FactorioApi.Entity { Name = name }),
                            Tiles = new[] { new FactorioApi.Tile { Name = "concrete" } },
                        },
                    },
                    new FactorioApi.BlueprintEnvelope { UpgradePlanner = new FactorioApi.UpgradePlanner() },
                },
            },
        };
        var payloads = new PayloadCache();
        await payloads.EnsureInitializedGraph(envelope);

        var json = PayloadGraph.Create(envelope, payloads).ToJson();

        PayloadGraph.FormatVersion.Should().Be(1);
        json.Should().Be(ExpectedJson, "graphs stored by an older release are still read. " +
            "Increase {0} together with this test", nameof(PayloadGraph.FormatVersion));
        PayloadGraph.Parse(BinaryData.FromString(json)).ToJson().Should().Be(json);
    }
}
