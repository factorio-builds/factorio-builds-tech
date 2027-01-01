using Azure.Storage.Blobs;
using FactorioTech.Core;
using FactorioTech.Core.Domain;
using FactorioTech.Core.Services;
using FactorioTech.Tests.Helpers;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Xunit;

namespace FactorioTech.Tests.Api;

[Collection(ApiCollection.Name)]
[Trait("Type", "Slow")]
public class PayloadGraphTests
{
    private readonly ApiFixture api;

    public PayloadGraphTests(ApiFixture api) => this.api = api;

    [Fact]
    public async Task StoredGraph_ShouldGiveTheSameResponse_AsTheComputedOne()
    {
        var (client, _) = await api.CreateUser();
        var duplicate = UniqueBlueprint.Create("Duplicate");
        var hash = await client.CreatePayload(await EncodeBook(duplicate));

        foreach (var url in new[] { $"/payloads/{hash}?include_children=true", $"/payloads/{hash}" })
        {
            (await StoredGraph(hash).ExistsAsync()).Value.Should().BeTrue();
            var stored = await client.GetStringAsync(url);
            await StoredGraph(hash).DeleteAsync();
            var computed = await client.GetStringAsync(url);

            stored.Should().Be(computed);
        }
    }

    [Fact]
    public async Task Graph_ShouldMatchTheDecodedBook()
    {
        var (client, _) = await api.CreateUser();
        var duplicate = UniqueBlueprint.Create("Duplicate");
        var hash = await client.CreatePayload(await EncodeBook(duplicate));

        var book = await client.GetAsync($"/payloads/{hash}?include_children=true").ShouldReturn(HttpStatusCode.OK);

        // the planners are left out
        var children = book.GetProperty("children");
        children.EnumerateArray().Select(c => c.GetProperty("label").GetString())
            .Should().Equal("Duplicate", "Level 1", "Duplicate");
        book.LinkNames().Should().NotContain("rendering");

        var blueprint = children[0];
        var encoded = await new BlueprintConverter().Encode(new FactorioApi.BlueprintEnvelope { Blueprint = duplicate });
        blueprint.GetProperty("encoded").GetString().Should().Be(encoded);
        blueprint.GetProperty("hash").GetString().Should().Be(Hash.Compute(encoded).ToString());
        blueprint.GetProperty("entities").GetRawText().Should().Be(@"{""transport-belt"":2,""inserter"":1}");
        blueprint.LinkNames().Should().Contain("rendering");
        children[2].GetRawText().Should().Be(blueprint.GetRawText());

        var level = children[1];
        for (var i = 2; i <= 5; i++)
        {
            level = level.GetProperty("children")[0];
            level.GetProperty("label").GetString().Should().Be($"Level {i}");
        }

        level.GetProperty("children")[0].GetProperty("label").GetString().Should().Be("Tief \u0000 \"unten\" 🚂");
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Graph_ShouldOnlyLackTheEncodedStrings_WhenTheyAreNotIncluded(bool includeChildren)
    {
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload(await EncodeBook());
        var url = $"/payloads/{hash}?include_children={includeChildren}";

        var complete = await client.GetStringAsync(url);
        var reduced = await client.GetStringAsync($"{url}&include_encoded=false");

        complete.Should().Contain(@"""encoded"":");
        reduced.Should().Be(Regex.Replace(complete, @"""encoded"":""[^""]*"",", ""));
    }

    [Fact]
    public async Task CreatedGraph_ShouldOnlyLackTheEncodedStrings_WhenTheyAreNotIncluded()
    {
        var (client, _) = await api.CreateUser();
        var encoded = await EncodeBook();

        var complete = await CreatePayload("/payloads");
        var reduced = await CreatePayload("/payloads?include_encoded=false");

        // the outer book, the duplicate twice, and the five nested books with a blueprint in the last one
        Regex.Matches(complete, @"""encoded"":""0").Should().HaveCount(9);
        JsonDocument.Parse(complete).RootElement.GetProperty("payload").GetProperty("encoded").GetString().Should().Be(encoded);
        reduced.Should().Be(Regex.Replace(complete, @"""encoded"":""[^""]*"",", ""));

        async Task<string> CreatePayload(string url)
        {
            var response = await client.PutAsJsonAsync(url, new { encoded });
            response.StatusCode.Should().Be(HttpStatusCode.OK);
            return await response.Content.ReadAsStringAsync();
        }
    }

    [Fact]
    public async Task Graph_ShouldBeStored_WhenAnExistingPayloadIsRead()
    {
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload(await EncodeBook());
        await StoredGraph(hash).DeleteAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 5)
            .Select(_ => client.GetStringAsync($"/payloads/{hash}?include_children=true")));

        responses.Distinct().Should().ContainSingle();
        (await StoredGraph(hash).ExistsAsync()).Value.Should().BeTrue();
    }

    [Fact]
    public async Task Graph_ShouldBeStored_WhenABuildIsRead()
    {
        var (client, _) = await api.CreateUser();
        var build = await client.CreateBuild(encoded: await EncodeBook());
        var stored = await client.GetStringAsync(build.Link("self"));
        var hash = JsonDocument.Parse(stored).RootElement
            .GetProperty("latest_version").GetProperty("payload").GetProperty("hash").GetString()!;
        await StoredGraph(hash).DeleteAsync();

        (await client.GetStringAsync(build.Link("self"))).Should().Be(stored);
        (await StoredGraph(hash).ExistsAsync()).Value.Should().BeTrue();
    }

    [Fact]
    public async Task Graph_ShouldBeComputed_WhenAChildIsNotInTheDatabase()
    {
        var (client, _) = await api.CreateUser();
        var child = UniqueBlueprint.Create("Missing");
        var hash = await client.CreatePayload(await EncodeBook(child));
        var url = $"/payloads/{hash}?include_children=true";
        var expected = await client.GetStringAsync(url);

        await using var dbContext = api.CreateDbContext();
        var childHash = Hash.Compute(await new BlueprintConverter().Encode(new FactorioApi.BlueprintEnvelope { Blueprint = child }));
        (await dbContext.Payloads.Where(p => p.Hash == childHash).ExecuteDeleteAsync()).Should().Be(1);

        (await client.GetStringAsync(url)).Should().Be(expected);
    }

    [Theory]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("{}")]
    [InlineData(@"{""Hash"":""f8283ab0")]
    public async Task InvalidStoredGraph_ShouldBeReplaced(string content)
    {
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload(await EncodeBook());
        var url = $"/payloads/{hash}?include_children=true";
        var expected = await client.GetStringAsync(url);
        var valid = (await StoredGraph(hash).DownloadContentAsync()).Value.Content.ToString();
        await StoredGraph(hash).UploadAsync(BinaryData.FromString(content), true);

        (await client.GetStringAsync(url)).Should().Be(expected);
        (await StoredGraph(hash).DownloadContentAsync()).Value.Content.ToString().Should().Be(valid);
    }

    [Fact]
    public async Task DeleteRenderingLink_ShouldDependOnTheUser_WhenTheGraphIsStored()
    {
        var (client, _) = await api.CreateUser();
        var (admin, _) = await api.CreateUser(Role.Administrator);
        var hash = await admin.CreatePayload();

        foreach (var (user, isAdmin) in new[] { (admin, true), (client, false), (admin, true) })
        {
            var payload = await user.GetAsync($"/payloads/{hash}").ShouldReturn(HttpStatusCode.OK);
            payload.LinkNames().Contains("delete_rendering").Should().Be(isAdmin);
        }
    }

    [Fact]
    public async Task Graph_ShouldBeComputed_WhenTheStorageIsUnavailable()
    {
        var (client, _) = await api.CreateUser();
        var hash = Hash.Parse(await client.CreatePayload(await EncodeBook()));
        await using var dbContext = api.CreateDbContext();
        var payload = await dbContext.Payloads.AsNoTracking().SingleAsync(p => p.Hash == hash);
        var service = new PayloadGraphService(NullLogger<PayloadGraphService>.Instance, dbContext, new BlueprintConverter(),
            new BlobServiceClient("DefaultEndpointsProtocol=http;AccountName=test;AccountKey=dGVzdA==;BlobEndpoint=http://127.0.0.1:1/test;"));

        var (graph, encodedByHash) = await service.GetGraphWithEncoded(payload);

        graph.ToJson().Should().Be((await StoredGraph(hash.ToString()).DownloadContentAsync()).Value.Content.ToString());
        encodedByHash.Keys.Should().BeEquivalentTo(graph.Descendants().Select(p => p.Hash).Append(hash).Distinct());
        await service.Invoking(s => s.Save(graph)).Should().NotThrowAsync();
    }

    [Fact]
    public async Task Build_ShouldBeTheSame_WhenItsGraphIsNotStored()
    {
        var (client, user) = await api.CreateUser();
        var hash = await client.CreatePayload(await EncodeBook());
        await client.PostAsync("/builds", ApiClientExtensions.BuildForm(hash)).ShouldReturn(HttpStatusCode.Created);
        var url = $"/builds/{user.UserName}/my-build?include_encoded=false";

        var stored = await client.GetStringAsync(url);
        await StoredGraph(hash).DeleteAsync();
        var computed = await client.GetStringAsync(url);

        computed.Should().Be(stored);
        (await StoredGraph(hash).ExistsAsync()).Value.Should().BeTrue();
    }

    [Fact]
    public async Task StoredGraph_ShouldBeReadWithoutThePayload()
    {
        var (client, _) = await api.CreateUser();
        var hash = Hash.Parse(await client.CreatePayload(await EncodeBook()));
        // fails on any query
        var service = new PayloadGraphService(NullLogger<PayloadGraphService>.Instance, null!, new BlueprintConverter(), api.Blobs);

        (await service.GetGraph(hash)).Hash.Should().Be(hash);
    }

    private BlobClient StoredGraph(string hash) =>
        api.Blobs.GetBlobContainerClient("data").GetBlobClient(PayloadGraphService.GetBlobPath(Hash.Parse(hash)));

    /// <summary>
    ///     A book with planners, the same blueprint twice, and five more books inside each other.
    /// </summary>
    private static async Task<string> EncodeBook(FactorioApi.Blueprint? duplicate = null)
    {
        duplicate ??= UniqueBlueprint.Create("Duplicate");
        var nested = new FactorioApi.BlueprintEnvelope { Blueprint = UniqueBlueprint.Create("Tief \u0000 \"unten\" 🚂") };
        for (var i = 5; i > 0; i--)
        {
            nested = new FactorioApi.BlueprintEnvelope
            {
                BlueprintBook = new FactorioApi.BlueprintBook { Label = $"Level {i}", Blueprints = new[] { nested } },
            };
        }

        return await UniqueBlueprint.EncodeBook("Outer",
            new FactorioApi.BlueprintEnvelope { Index = 0, Blueprint = duplicate },
            new FactorioApi.BlueprintEnvelope { Index = 1, UpgradePlanner = new FactorioApi.UpgradePlanner { Label = "Upgrade" } },
            nested,
            new FactorioApi.BlueprintEnvelope { Index = 3, DeconstructionPlanner = new FactorioApi.DeconstructionPlanner() },
            new FactorioApi.BlueprintEnvelope { Index = 4, Blueprint = duplicate });
    }
}
