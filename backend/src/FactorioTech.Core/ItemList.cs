using System.Collections;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace FactorioTech.Core;

/// <summary>
///     The entities or tiles of a decoded blueprint, as json. The objects of a large book, which has hundreds of
///     thousands of them, take ten times as much memory. They are only needed to count them, and to encode them again.
/// </summary>
public sealed class ItemList<T> : IEnumerable<T> where T : FactorioApi.Item
{
    private readonly byte[] json;

    public IReadOnlyDictionary<string, int> Stats { get; }

    private ItemList(byte[] json, IReadOnlyDictionary<string, int> stats)
    {
        this.json = json;
        Stats = stats;
    }

    /// <summary>
    ///     Parses the json of all items.
    /// </summary>
    public IEnumerator<T> GetEnumerator() => JsonSerializer.Deserialize<List<T>>(json)!.GetEnumerator();

    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();

    public sealed class Converter : JsonConverter<IEnumerable<T>>
    {
        public override IEnumerable<T> Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            var items = JsonSerializer.Deserialize<List<T>>(ref reader, options)!;
            return new ItemList<T>(JsonSerializer.SerializeToUtf8Bytes(items, options), items.ToItemStats());
        }

        public override void Write(Utf8JsonWriter writer, IEnumerable<T> value, JsonSerializerOptions options)
        {
            if (value is ItemList<T> list)
                writer.WriteRawValue(list.json, skipInputValidation: true);
            else
                JsonSerializer.Serialize(writer, value.ToList(), options);
        }
    }
}
