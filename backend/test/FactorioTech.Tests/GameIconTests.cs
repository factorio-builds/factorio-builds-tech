using FactorioTech.Core;
using FactorioTech.Core.Domain;
using FactorioTech.Core.Services;
using FluentAssertions;
using System.Text.Json;
using Xunit;

namespace FactorioTech.Tests;

public class GameIconTests
{
    [Theory]
    [Trait("Type", "Fast")]
    [InlineData(@"{""name"":""iron-plate"",""type"":""item""}", IconType.Item, "iron-plate")]
    [InlineData(@"{""name"":""iron-plate""}", IconType.Item, "iron-plate")] // 2.x omits the default type
    [InlineData(@"{""name"":""signal-A"",""type"":""virtual""}", IconType.Virtual, "signal-A")]
    [InlineData(@"{""name"":""vulcanus"",""type"":""space-location""}", IconType.Item, "vulcanus")]
    [InlineData(@"{""name"":""legendary"",""type"":""quality""}", IconType.Item, "legendary")]
    [InlineData(@"{""name"":""water"",""type"":""fluid""}", IconType.Item, "water")]
    public void SignalTypesAreMapped(string signal, IconType expectedType, string expectedName)
    {
        var icon = JsonSerializer.Deserialize<FactorioApi.Icon>(
            $@"{{""index"":1,""signal"":{signal}}}", BlueprintConverter.JsonSerializerOptions)!;

        new[] { icon }.ToGameIcons().Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new GameIcon(expectedType, expectedName));
    }
}
