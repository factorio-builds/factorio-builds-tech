using FactorioTech.Core;
using FactorioTech.Core.Services;

namespace FactorioTech.Tests.Helpers;

/// <summary>
///     Encodes blueprints that no other test uses. A payload can only be published once.
/// </summary>
public static class UniqueBlueprint
{
    public static Task<string> Encode(string? label = null, ulong version = 281474976710656) =>
        new BlueprintConverter().Encode(new FactorioApi.BlueprintEnvelope { Blueprint = Create(label, version) });

    public static Task<string> EncodeBook(string label, params FactorioApi.BlueprintEnvelope[] children) =>
        new BlueprintConverter().Encode(new FactorioApi.BlueprintEnvelope
        {
            BlueprintBook = new FactorioApi.BlueprintBook
            {
                Label = label,
                Description = Guid.NewGuid().ToString(),
                Version = 281474976710656,
                Blueprints = children,
            },
        });

    public static FactorioApi.Blueprint Create(string? label = null, ulong version = 281474976710656) => new()
    {
        Label = label ?? "Unique blueprint",
        Description = Guid.NewGuid().ToString(),
        Version = version,
        Icons = new[]
        {
            new FactorioApi.Icon { Index = 1, Signal = new FactorioApi.SignalId { Type = "item", Name = "spidertron" } },
        },
        Entities = new[]
        {
            new FactorioApi.Entity { Name = "transport-belt" },
            new FactorioApi.Entity { Name = "transport-belt" },
            new FactorioApi.Entity { Name = "inserter" },
        },
        Tiles = new[] { new FactorioApi.Tile { Name = "concrete" } },
    };
}
