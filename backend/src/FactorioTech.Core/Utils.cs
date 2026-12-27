using FactorioTech.Core.Domain;
using System.Runtime.CompilerServices;

namespace FactorioTech.Core;

public static class Utils
{
    /// <summary>
    /// Shamelessly stolen from Kotlin
    ///
    ///     inline fun <T, R> T.let(block: (T) -> R): R
    ///
    /// see https://kotlinlang.org/api/latest/jvm/stdlib/kotlin/let.html
    /// </summary>
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static TR Let<T, TR>(this T v, Func<T, TR> f) => f(v);

    /// <summary>
    /// Factorio 2.x omits the signal type when it is "item" and adds new types such as "space-location" and
    /// "quality". We only distinguish virtual signals, because that's the only distinction the icon assets make.
    /// </summary>
    public static IEnumerable<GameIcon> ToGameIcons(this IEnumerable<FactorioApi.Icon>? icons) =>
        icons?.OrderBy(i => i.Index)
            .Where(i => !string.IsNullOrEmpty(i.Signal?.Name))
            .Select(i => new GameIcon(ToIconType(i.Signal.Type), i.Signal.Name))
        ?? Enumerable.Empty<GameIcon>();

    private static IconType ToIconType(string? signalType) =>
        signalType is "virtual" or "virtual-signal" ? IconType.Virtual : IconType.Item;

    public static IReadOnlyDictionary<string, int> ToItemStats<T>(this IEnumerable<T>? items) where T : FactorioApi.Item =>
        (items as ItemList<T>)?.Stats
        ?? items?.GroupBy(e => e.Name)
            .OrderByDescending(g => g.Count())
            .ToDictionary(g => g.Key.ToLowerInvariant(), g => g.Count())
        ?? new Dictionary<string, int>(0);
}
