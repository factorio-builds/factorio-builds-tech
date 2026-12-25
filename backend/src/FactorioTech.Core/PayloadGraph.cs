using FactorioTech.Core.Domain;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace FactorioTech.Core;

/// <summary>
///     Everything the API returns about a payload and its descendants, except for the encoded strings.
/// </summary>
public sealed class PayloadGraph
{
    /// <summary>
    ///     Part of the path of every stored graph. Increase it when the stored values would be different: when a
    ///     property here, <see cref="Create" />, or the mapping of icons, items or types changes.
    /// </summary>
    public const int FormatVersion = 1;

    private static readonly JsonSerializerOptions JsonSerializerOptions = new()
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Converters = { new HashJsonConverter() },
    };

    public required Hash Hash { get; init; }
    public required PayloadType Type { get; init; }
    public required Version GameVersion { get; init; }
    public string? Label { get; init; }
    public string? Description { get; init; }
    public required IReadOnlyList<GameIcon> Icons { get; init; }

    /// <summary>Only set for blueprints. The order of the items is part of the API response.</summary>
    public IReadOnlyDictionary<string, int>? Entities { get; init; }

    /// <inheritdoc cref="Entities" />
    public IReadOnlyDictionary<string, int>? Tiles { get; init; }

    /// <summary>The blueprints and books in a book, in their original order. Planners are left out.</summary>
    public IReadOnlyList<PayloadGraph>? Children { get; init; }

    public static PayloadGraph Create(FactorioApi.BlueprintEnvelope envelope, PayloadCache payloads)
    {
        var payload = payloads[envelope];

        return new PayloadGraph
        {
            Hash = payload.Hash,
            Type = payload.Type,
            GameVersion = payload.GameVersion,
            Label = envelope.Entity.Label,
            Description = envelope.Entity.Description,
            Icons = envelope.Entity.Icons.ToGameIcons().ToList(),
            Entities = envelope.Blueprint?.Entities.ToItemStats(),
            Tiles = envelope.Blueprint?.Tiles.ToItemStats(),
            Children = envelope.BlueprintBook?.Blueprints?
                .Where(e => e.Blueprint != null || e.BlueprintBook != null)
                .Select(e => Create(e, payloads))
                .ToList(),
        };
    }

    public static PayloadGraph Parse(BinaryData json) =>
        JsonSerializer.Deserialize<PayloadGraph>(json.ToMemory().Span, JsonSerializerOptions)
        ?? throw new JsonException("The payload graph is empty.");

    public string ToJson() => JsonSerializer.Serialize(this, JsonSerializerOptions);

    public IEnumerable<PayloadGraph> Descendants() =>
        Children?.SelectMany(c => c.Descendants().Prepend(c)) ?? Enumerable.Empty<PayloadGraph>();
}
