using FactorioTech.Core;
using FluentAssertions;
using System.ComponentModel.DataAnnotations;
using Xunit;

namespace FactorioTech.Tests;

[Trait("Type", "Fast")]
public class BlueprintStringAttributeTests
{
    private static readonly RegularExpressionAttribute Pattern = new(AppConfig.Policies.BlueprintString.AllowedCharactersRegex);

    [Fact]
    public void ShouldAcceptTheSameStringsAsThePattern()
    {
        // every string of up to 6 of these characters, and of 9 characters that end in up to 4 of them
        var characters = new[] { "0", "A", "/", "=", "-", "\n" };
        var inputs = Enumerable.Range(0, 6).Aggregate(
            new List<string> { "" },
            (all, length) => all.Concat(all.Where(s => s.Length == length).SelectMany(s => characters.Select(c => s + c)).ToList()).ToList());
        inputs.AddRange(inputs.Where(s => s.Length <= 4).Select(s => "0AAAAAAAA"[..(9 - s.Length)] + s).ToList());

        inputs.Should().Contain(s => s.Length > 0 && Pattern.IsValid(s)).And.Contain(s => !Pattern.IsValid(s));
        inputs.Where(s => new BlueprintStringAttribute().IsValid(s) != Pattern.IsValid(s)).Should().BeEmpty();
        new BlueprintStringAttribute().IsValid(null).Should().BeTrue();
    }

    [Fact]
    public void ShouldRejectALargeStringWithoutATimeout()
    {
        var input = "0" + new string('A', 40_000_000);

        new BlueprintStringAttribute().IsValid(input).Should().BeTrue();
        new BlueprintStringAttribute().IsValid(input[..^1] + "!").Should().BeFalse();
    }
}
