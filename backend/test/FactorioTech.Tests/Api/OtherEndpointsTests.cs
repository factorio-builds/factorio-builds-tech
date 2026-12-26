using FactorioTech.Core.Domain;
using FactorioTech.Tests.Helpers;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using SixLabors.ImageSharp;
using Swashbuckle.AspNetCore.Swagger;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace FactorioTech.Tests.Api;

[Collection(ApiCollection.Name)]
[Trait("Type", "Slow")]
public class OtherEndpointsTests
{
    private readonly ApiFixture api;

    public OtherEndpointsTests(ApiFixture api) => this.api = api;

    [Fact]
    public async Task ValidateUsername_ShouldCheckFormatAndAvailability()
    {
        var (_, user) = await api.CreateUser();
        var client = api.CreateClient();

        await ShouldValidate(client, "validate-username", "somebody-new", valid: true, available: true);
        await ShouldValidate(client, "validate-username", user.UserName, valid: true, available: false);
        await ShouldValidate(client, "validate-username", "no spaces", valid: false, available: false);
        await ShouldValidate(client, "validate-username", "admin", valid: false, available: false);
    }

    [Fact]
    public async Task ValidateSlug_ShouldCheckTheBuildsOfTheUser()
    {
        var (client, _) = await api.CreateUser();
        await client.CreateBuild("taken-slug");
        var (other, _) = await api.CreateUser();

        await ShouldValidate(client, "validate-slug", "taken-slug", valid: true, available: false);
        await ShouldValidate(other, "validate-slug", "taken-slug", valid: true, available: true);
        await ShouldValidate(client, "convert-and-validate-title", "Taken slug!", valid: true, available: false);
    }

    [Theory]
    [InlineData("validate-slug")]
    [InlineData("convert-and-validate-title")]
    public async Task ValidateSlug_ShouldRequireALogin(string endpoint) =>
        await api.CreateClient().PostAsJsonAsync($"/rpc/{endpoint}", "a-slug").ShouldReturn(HttpStatusCode.Unauthorized);

    [Fact]
    public async Task TestEndpoints_ShouldRequireTheirRole()
    {
        var (user, _) = await api.CreateUser();
        var (moderator, _) = await api.CreateUser(Role.Moderator);
        var (admin, _) = await api.CreateUser(Role.Administrator);

        await api.CreateClient().GetAsync("/rpc/test-auth").ShouldReturn(HttpStatusCode.Unauthorized);
        await user.GetAsync("/rpc/test-auth").ShouldReturn(HttpStatusCode.OK);
        await user.GetAsync("/rpc/test-moderator").ShouldReturn(HttpStatusCode.Forbidden);
        await moderator.GetAsync("/rpc/test-moderator").ShouldReturn(HttpStatusCode.OK);
        await moderator.GetAsync("/rpc/test-admin").ShouldReturn(HttpStatusCode.Forbidden);
        await admin.GetAsync("/rpc/test-admin").ShouldReturn(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("br")]
    [InlineData("gzip")]
    public async Task Json_ShouldBeCompressed_WhenTheClientAcceptsIt(string encoding)
    {
        var client = api.CreateClient();
        var expected = await client.GetStringAsync("/builds");
        var request = new HttpRequestMessage(HttpMethod.Get, "/builds");
        request.Headers.AcceptEncoding.ParseAdd(encoding);

        var response = await client.SendAsync(request);

        response.Content.Headers.ContentEncoding.Should().Equal(encoding);
        response.Headers.Vary.Should().Contain("Accept-Encoding");
        await using var body = await response.Content.ReadAsStreamAsync();
        await using Stream decompressed = encoding == "br"
            ? new BrotliStream(body, CompressionMode.Decompress)
            : new GZipStream(body, CompressionMode.Decompress);
        (await new StreamReader(decompressed).ReadToEndAsync()).Should().Be(expected);
    }

    [Theory]
    [InlineData("item", "inserter", "inserter.png", 32, 64)]
    [InlineData("item", "stone-wall", "wall.png", 64, 0)]
    [InlineData("virtual", "signal-a", "signal/signal_a.png", 16, 96)]
    public async Task GameIcon_ShouldBeCutFromTheGameFiles(string type, string key, string file, int size, int offset)
    {
        // the game stores all sizes of an icon next to each other
        var container = api.Blobs.GetBlobContainerClient("factorio");
        await container.CreateIfNotExistsAsync();
        await container.GetBlobClient($"1.1.61/data/base/graphics/icons/{file}")
            .UploadAsync(new MemoryStream(TestImage.Png(120, 64, marked: new Rectangle(offset, 0, size, size))), overwrite: true);

        var icon = await api.CreateClient().GetByteArrayAsync($"/assets/icon/{size}/{type}/{key}.png");

        Image.Load(icon).Size().Should().Be(new Size(size, size));
        TestImage.IsAllMarked(icon).Should().BeTrue();
    }

    [Fact]
    public async Task GameIcon_ShouldOnlyBeReadOnce()
    {
        var container = api.Blobs.GetBlobContainerClient("factorio");
        await container.CreateIfNotExistsAsync();
        var blob = container.GetBlobClient("1.1.61/data/base/graphics/icons/read-once.png");
        await blob.UploadAsync(new MemoryStream(TestImage.Png(120, 64)), overwrite: true);
        const string url = "/assets/icon/64/item/read-once.png";

        var first = await api.CreateClient().GetByteArrayAsync(url);
        await blob.DeleteAsync();

        (await api.CreateClient().GetByteArrayAsync(url)).Should().Equal(first);
    }

    [Fact]
    public async Task GameIcon_ShouldNotBeFound_WhenTheGameHasNoSuchIcon()
    {
        var response = await api.CreateClient().GetAsync("/assets/icon/64/item/does-not-exist.png");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        response.Headers.CacheControl!.ToString().Should().Be("no-cache");
    }

    /// <summary>
    ///     The frontend's API client is generated from this document.
    /// </summary>
    [Fact]
    public void OpenApi_ShouldDescribeEveryEndpoint()
    {
        using var scope = api.Services.CreateScope();
        var document = scope.ServiceProvider.GetRequiredService<ISwaggerProvider>().GetSwagger("v1");

        document.Paths.Keys.Should().Contain(new[]
        {
            "/builds", "/builds/{owner}/{slug}", "/builds/{owner}/{slug}/followers", "/builds/{owner}/{slug}/versions",
            "/payloads", "/payloads/{hash}", "/users/{username}/builds",
        });

        var operations = document.Paths["/builds"].Operations.ToDictionary(o => o.Key.ToString(), o => o.Value);
        operations["Get"].Responses.Keys.Should().NotContain("401");
        operations["Post"].Responses.Keys.Should().Contain("401");
    }

    private static async Task ShouldValidate(HttpClient client, string endpoint, string input, bool valid, bool available)
    {
        var result = await client.PostAsJsonAsync($"/rpc/{endpoint}", input).ShouldReturn(HttpStatusCode.OK);

        result.GetProperty("is_valid").GetBoolean().Should().Be(valid, input);
        result.GetProperty("is_available").GetBoolean().Should().Be(available, input);
    }
}
