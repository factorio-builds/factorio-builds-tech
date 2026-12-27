using System.Buffers;
using System.ComponentModel.DataAnnotations;

namespace FactorioTech.Core;

/// <summary>
///     Accepts the same strings as <see cref="AppConfig.Policies.BlueprintString.AllowedCharactersRegex" />, which still
///     describes them in the OpenAPI document. On a string of several megabytes, the regular expression needs eight
///     times its size in memory, and gives up with an exception after two seconds.
/// </summary>
public sealed class BlueprintStringAttribute : RegularExpressionAttribute
{
    private static readonly SearchValues<char> Base64Characters =
        SearchValues.Create("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/");

    public BlueprintStringAttribute() : base(AppConfig.Policies.BlueprintString.AllowedCharactersRegex) { }

    public override bool IsValid(object? value)
    {
        // [Required] is responsible for these
        if (value is not string { Length: > 0 } input)
            return value is null or "";

        if (input[0] != '0' || input.Length < 5 || input.Length % 4 != 1)
            return false;

        var characters = input.AsSpan(1);
        if (characters[^1] == '=')
            characters = characters[^2] == '=' ? characters[..^2] : characters[..^1];

        return !characters.ContainsAnyExcept(Base64Characters);
    }
}
