using FactorioTech.Core;
using FactorioTech.Core.Domain;
using FluentAssertions;
using Xunit;

namespace FactorioTech.Tests;

[Trait("Type", "Fast")]
public class CoreTypesTests
{
    [Theory]
    [InlineData("", "")]
    [InlineData("Title", "title")]
    [InlineData("LatestGameVersion", "latest_game_version")]
    [InlineData("already_snake", "already_snake")]
    [InlineData("HTTPServer", "http_server")]
    [InlineData("Square64", "square64")]
    [InlineData("With Space", "with_space")]
    [InlineData("With-Dash", "with_dash")]
    public void SnakeCaseNamingPolicy_ShouldConvert(string input, string expected) =>
        new SnakeCaseNamingPolicy().ConvertName(input).Should().Be(expected);

    [Fact]
    public void Hash_ShouldOnlyParseMd5()
    {
        var hash = Hash.Compute("factorio");

        Hash.Parse(hash.ToString()).Should().Be(hash);
        (hash == Hash.Compute("factorio")).Should().BeTrue();
        (hash != Hash.Compute("other")).Should().BeTrue();

        foreach (var invalid in new[] { null, "", "abc", hash.ToString().ToUpperInvariant() })
        {
            Hash.TryParse(invalid, out _).Should().BeFalse();
            FluentActions.Invoking(() => Hash.Parse(invalid)).Should().Throw<ArgumentOutOfRangeException>();
        }
    }
}
