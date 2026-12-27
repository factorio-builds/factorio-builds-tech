using FactorioTech.Core;
using FactorioTech.Core.Domain;
using FactorioTech.Tests.Helpers;
using FluentAssertions;
using SixLabors.ImageSharp;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Xunit;

namespace FactorioTech.Tests.Api;

[Collection(ApiCollection.Name)]
[Trait("Type", "Slow")]
public class PayloadEndpointsTests
{
    private readonly ApiFixture api;

    public PayloadEndpointsTests(ApiFixture api)
    {
        this.api = api;
        api.Renderer.Reset();
    }

    [Fact]
    public async Task CreatePayload_ShouldReturnTheParsedBlueprint()
    {
        var (client, _) = await api.CreateUser();

        var body = await client.PutAsJsonAsync("/payloads", new { encoded = await UniqueBlueprint.Encode("My Nice Belt!") })
            .ShouldReturn(HttpStatusCode.OK);

        var payload = body.GetProperty("payload");
        payload.GetProperty("type").GetString().Should().Be("blueprint");
        payload.GetProperty("label").GetString().Should().Be("My Nice Belt!");
        payload.GetProperty("game_version").GetString().Should().Be("1.0.0.0");
        payload.GetProperty("entities").GetProperty("transport-belt").GetInt32().Should().Be(2);
        payload.GetProperty("tiles").GetProperty("concrete").GetInt32().Should().Be(1);
        payload.GetProperty("icons")[0].GetProperty("type").GetString().Should().Be("item");

        var slug = body.GetProperty("extracted_slug");
        slug.GetProperty("slug").GetString().Should().Be("my-nice-belt");
        slug.GetProperty("is_valid").GetBoolean().Should().BeTrue();
        slug.GetProperty("is_available").GetBoolean().Should().BeTrue();
    }

    [Fact]
    public async Task CreatePayload_ShouldAcceptTheSameBlueprintTwice()
    {
        var (client, _) = await api.CreateUser();
        var encoded = await UniqueBlueprint.Encode();

        (await client.CreatePayload(encoded)).Should().Be(await client.CreatePayload(encoded));
    }

    [Fact]
    public async Task CreatePayload_ShouldStoreEveryBlueprintOfABook()
    {
        var (client, _) = await api.CreateUser();
        var book = await UniqueBlueprint.EncodeBook("Outer",
            new FactorioApi.BlueprintEnvelope { Index = 0, Blueprint = UniqueBlueprint.Create("Child") },
            new FactorioApi.BlueprintEnvelope
            {
                Index = 1,
                BlueprintBook = new FactorioApi.BlueprintBook
                {
                    Label = "Inner",
                    Blueprints = new[] { new FactorioApi.BlueprintEnvelope { Blueprint = UniqueBlueprint.Create("Grandchild") } },
                },
            });

        var hash = await client.CreatePayload(book);

        var payload = await client.GetAsync($"/payloads/{hash}?include_children=true").ShouldReturn(HttpStatusCode.OK);
        payload.GetProperty("type").GetString().Should().Be("blueprint-book");
        var children = payload.GetProperty("children");
        children.EnumerateArray().Select(c => c.GetProperty("label").GetString()).Should().Equal("Child", "Inner");
        var grandchild = children[1].GetProperty("children")[0];
        grandchild.GetProperty("label").GetString().Should().Be("Grandchild");
        await client.GetAsync($"/payloads/{grandchild.GetProperty("hash").GetString()}").ShouldReturn(HttpStatusCode.OK);

        var withoutChildren = await client.GetAsync($"/payloads/{hash}").ShouldReturn(HttpStatusCode.OK);
        withoutChildren.TryGetProperty("children", out _).Should().BeFalse();
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Details_ShouldBeCachedPerOrigin(bool includeChildren)
    {
        const string origin = "http://localhost:3000";
        var (client, _) = await api.CreateUser();
        var url = $"/payloads/{await client.CreatePayload()}?include_children={includeChildren}";

        // without `Vary`, the browser would reuse this answer for the website, and refuse it without the CORS headers
        var opened = await client.GetAsync(url);
        opened.StatusCode.Should().Be(HttpStatusCode.OK);
        opened.Headers.CacheControl!.ToString().Should().Be("max-age=3600, private");
        opened.Headers.Vary.Should().Contain("Origin");
        opened.Headers.Contains("Access-Control-Allow-Origin").Should().BeFalse();

        var fetched = await client.SendAsync(new HttpRequestMessage(HttpMethod.Get, url) { Headers = { { "Origin", origin } } });
        fetched.StatusCode.Should().Be(HttpStatusCode.OK);
        fetched.Headers.CacheControl!.ToString().Should().Be("max-age=3600, private");
        fetched.Headers.Vary.Should().Contain("Origin");
        fetched.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal(origin);

        var preflight = await client.SendAsync(new HttpRequestMessage(HttpMethod.Options, url)
        {
            Headers = { { "Origin", origin }, { "Access-Control-Request-Method", "GET" }, { "Access-Control-Request-Headers", "authorization" } },
        });
        preflight.StatusCode.Should().Be(HttpStatusCode.NoContent);
        preflight.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal(origin);
        preflight.Headers.CacheControl.Should().BeNull();
    }

    [Fact]
    public async Task Details_ShouldNotBeCached_WhenThePayloadIsNotFound()
    {
        // it may be created later
        var response = await api.CreateClient().GetAsync($"/payloads/{Hash.Compute(Guid.NewGuid().ToString())}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (response.Headers.CacheControl?.MaxAge).Should().BeNull();
    }

    [Fact]
    public async Task Details_ShouldOnlyDependOnTheLogin_ForAdministrators()
    {
        var (client, _) = await api.CreateUser();
        var (moderator, _) = await api.CreateUser(Role.Moderator);
        var (admin, _) = await api.CreateUser(Role.Administrator);
        var hash = await client.CreatePayload();
        var url = $"/payloads/{hash}?include_children=true";

        // the browser may use a cached answer after a login or logout
        var guest = await api.CreateClient().GetStringAsync(url);
        (await client.GetStringAsync(url)).Should().Be(guest);
        (await moderator.GetStringAsync(url)).Should().Be(guest);
        (await admin.GetStringAsync(url)).Replace(
            $@",""delete_rendering"":{{""href"":""https://api.test/payloads/{hash}/rendering"",""method"":""DELETE""}}", "").Should().Be(guest);
    }

    [Theory]
    [InlineData("")]
    [InlineData("not a blueprint")]
    [InlineData("1eNq=")]
    public async Task CreatePayload_ShouldRejectAnythingElse(string encoded)
    {
        var (client, _) = await api.CreateUser();

        await client.PutAsJsonAsync("/payloads", new { encoded }).ShouldReturn(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task CreatePayload_ShouldRejectABookWithoutBlueprints()
    {
        var (client, _) = await api.CreateUser();

        var response = await client.PutAsJsonAsync("/payloads", new { encoded = await UniqueBlueprint.EncodeBook("Empty") });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task CreatePayload_ShouldRequireALogin()
    {
        var response = await api.CreateClient().PutAsJsonAsync("/payloads", new { encoded = await UniqueBlueprint.Encode() });

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task RawAndJson_ShouldReturnTheBlueprint()
    {
        var (client, _) = await api.CreateUser();
        var encoded = await UniqueBlueprint.Encode("Raw");
        var hash = await client.CreatePayload(encoded);

        (await client.GetStringAsync($"/payloads/{hash}/raw")).Should().Be(encoded);
        var json = await client.GetAsync($"/payloads/{hash}/json").ShouldReturn(HttpStatusCode.OK);
        json.GetProperty("blueprint").GetProperty("label").GetString().Should().Be("Raw");
    }

    [Fact]
    public async Task Raw_ShouldBeCompressed_WhenTheClientAcceptsIt()
    {
        var (client, _) = await api.CreateUser();
        var encoded = await UniqueBlueprint.Encode();
        var hash = await client.CreatePayload(encoded);
        var request = new HttpRequestMessage(HttpMethod.Get, $"/payloads/{hash}/raw") { Headers = { { "Accept-Encoding", "br" } } };

        var response = await client.SendAsync(request);

        response.Content.Headers.ContentEncoding.Should().Equal("br");
        response.Headers.Vary.Should().Contain("Accept-Encoding").And.Contain("Origin");
        await using var body = new BrotliStream(await response.Content.ReadAsStreamAsync(), CompressionMode.Decompress);
        (await new StreamReader(body).ReadToEndAsync()).Should().Be(encoded);
    }

    /// <summary>
    ///     Only an answer to a request with an origin has the CORS headers. Without `Vary`, a browser that opened the
    ///     address reuses that answer for the website, and then refuses it because the CORS headers are missing.
    /// </summary>
    [Theory]
    [InlineData("raw")]
    [InlineData("json")]
    public async Task RawAndJson_ShouldBeCachedPerOrigin(string endpoint)
    {
        const string origin = "http://localhost:3000";
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();
        var unknownHash = Hash.Compute(Guid.NewGuid().ToString());

        foreach (var (url, status) in new[]
        {
            ($"/payloads/{hash}/{endpoint}", HttpStatusCode.OK),
            ($"/payloads/{unknownHash}/{endpoint}", HttpStatusCode.NotFound),
        })
        {
            var opened = await client.GetAsync(url);
            opened.StatusCode.Should().Be(status);
            opened.Headers.Vary.Should().Contain("Origin");
            opened.Headers.Contains("Access-Control-Allow-Origin").Should().BeFalse();

            var fetched = await client.SendAsync(new HttpRequestMessage(HttpMethod.Get, url) { Headers = { { "Origin", origin } } });
            fetched.StatusCode.Should().Be(status);
            fetched.Headers.Vary.Should().Contain("Origin");
            fetched.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal(origin);
        }

        var preflight = await client.SendAsync(new HttpRequestMessage(HttpMethod.Options, $"/payloads/{hash}/{endpoint}")
        {
            Headers = { { "Origin", origin }, { "Access-Control-Request-Method", "GET" } },
        });
        preflight.StatusCode.Should().Be(HttpStatusCode.NoContent);
        preflight.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal(origin);
        preflight.Headers.CacheControl.Should().BeNull();
    }

    [Fact]
    public async Task Json_ShouldBeSentAsItWasEncoded()
    {
        var (client, _) = await api.CreateUser();
        // spaces, precise numbers and fields that we don't know would get lost if it was parsed
        var json = $@"{{""blueprint"": {{""item"":""blueprint"",""version"":281474976710656,""description"":""{Guid.NewGuid()}"",
            ""entities"":[{{""entity_number"":1,""name"":""pipe"",""position"":{{""x"":0.123456789012345,""y"":-1}},""future_field"":true}}]}}}}";
        using var compressed = new MemoryStream();
        await using (var zlib = new ZLibStream(compressed, CompressionLevel.SmallestSize, leaveOpen: true))
        {
            await zlib.WriteAsync(Encoding.UTF8.GetBytes(json));
        }

        var hash = await client.CreatePayload("0" + Convert.ToBase64String(compressed.ToArray()));
        var response = await client.GetAsync($"/payloads/{hash}/json");

        response.Content.Headers.ContentType!.MediaType.Should().Be("application/json");
        (await response.Content.ReadAsStringAsync()).Should().Be(json);
    }

    [Fact]
    public async Task UnknownPayload_ShouldNotBeFound()
    {
        var client = api.CreateClient();
        var hash = Hash.Compute(Guid.NewGuid().ToString());

        foreach (var url in new[] { $"/payloads/{hash}", $"/payloads/{hash}/raw", $"/payloads/{hash}/json", $"/images/renderings/{hash}" })
        {
            await client.GetAsync(url).ShouldReturn(HttpStatusCode.NotFound);
        }

        await client.GetAsync("/payloads/not-a-hash").ShouldReturn(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Rendering_ShouldBeRequestedOnceAndStored()
    {
        var (client, _) = await api.CreateUser();
        var encoded = await UniqueBlueprint.Encode();
        var hash = await client.CreatePayload(encoded);
        api.RendererReturns(TestImage.Png(320, 200));

        var first = Image.Load(await client.GetByteArrayAsync($"/images/renderings/{hash}"));
        var second = Image.Load(await client.GetByteArrayAsync($"/images/renderings/{hash}"));

        first.Size().Should().Be(new Size(320, 200));
        second.Size().Should().Be(first.Size());

        var (method, _, body) = api.Renderer.Requests.Should().ContainSingle().Subject;
        method.Should().Be(HttpMethod.Post);
        var request = JsonSerializer.Deserialize<JsonElement>(body);
        request.GetProperty("blueprint").GetString().Should().Be(encoded);
    }

    [Fact]
    public async Task Rendering_ShouldBeRequestedOnce_ByConcurrentRequests()
    {
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();
        api.RendererReturns(TestImage.Png(10, 10));
        var release = new TaskCompletionSource();
        api.Renderer.Ready = _ => release.Task;

        var images = Enumerable.Range(0, 10).Select(_ => client.GetAsync($"/images/renderings/{hash}")).ToArray();
        // a cover that is cropped from the rendering needs it too
        var build = client.PostAsync("/builds", ApiClientExtensions.BuildFormWithoutCover(hash).With("cover.hash", hash));
        await RendererWasAsked(1);
        await Task.Delay(500);
        release.SetResult();

        foreach (var image in images)
        {
            await image.ShouldReturn(HttpStatusCode.OK);
        }

        await build.ShouldReturn(HttpStatusCode.Created);
        api.Renderer.Requests.Should().ContainSingle();
    }

    [Fact]
    public async Task Rendering_ShouldBeFinished_WhenTheClientThatStartedItDisconnects()
    {
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();
        api.RendererReturns(TestImage.Png(10, 10));
        var release = new TaskCompletionSource();
        api.Renderer.Ready = _ => release.Task;

        using var disconnect = new CancellationTokenSource();
        var first = client.GetAsync($"/images/renderings/{hash}", disconnect.Token);
        await RendererWasAsked(1);
        var second = client.GetAsync($"/images/renderings/{hash}");
        await Task.Delay(200);
        await disconnect.CancelAsync();
        release.SetResult();

        await second.ShouldReturn(HttpStatusCode.OK);
        await first.Awaiting(r => r).Should().ThrowAsync<OperationCanceledException>();
        api.Renderer.Requests.Should().ContainSingle();
    }

    [Fact]
    public async Task Renderings_ShouldBeLimited_WithoutWaitingForASlowOne()
    {
        var (client, _) = await api.CreateUser();
        api.RendererReturns(TestImage.Png(10, 10));
        var stored = await client.CreatePayload();
        await client.GetAsync($"/images/renderings/{stored}").ShouldReturn(HttpStatusCode.OK);

        var slowBlueprint = await UniqueBlueprint.Encode();
        var slowHash = await client.CreatePayload(slowBlueprint);
        var hashes = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => client.CreatePayload()));
        var release = new TaskCompletionSource();
        int active = 0, most = 0;
        api.Renderer.Ready = async body =>
        {
            lock (hashes)
            {
                most = Math.Max(most, ++active);
            }

            var blueprint = JsonSerializer.Deserialize<JsonElement>(body).GetProperty("blueprint").GetString();
            await (blueprint == slowBlueprint ? release.Task : Task.Delay(50));

            lock (hashes)
            {
                active--;
            }
        };

        var slow = client.GetAsync($"/images/renderings/{slowHash}");
        await RendererWasAsked(2); // the first one was the stored rendering

        await client.GetAsync($"/images/renderings/{stored}").ShouldReturn(HttpStatusCode.OK);
        foreach (var other in hashes.Select(hash => client.GetAsync($"/images/renderings/{hash}")).ToArray())
        {
            await other.ShouldReturn(HttpStatusCode.OK);
        }

        most.Should().Be(AppConfig.Rendering.MaxConcurrentRequests);
        slow.IsCompleted.Should().BeFalse();
        release.SetResult();
        await slow.ShouldReturn(HttpStatusCode.OK);
    }

    private async Task RendererWasAsked(int times)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        while (api.Renderer.Requests.Count < times)
        {
            await Task.Delay(10, timeout.Token);
        }
    }

    [Fact]
    public async Task Rendering_ShouldBeScaledDown_WhenItIsTooLarge()
    {
        api.RendererReturns(TestImage.Png(2880, 1000));
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();

        var image = Image.Load(await client.GetByteArrayAsync($"/images/renderings/{hash}"));

        image.Size().Should().Be(new Size(1440, 500));
    }

    [Fact]
    public async Task Rendering_ShouldBeResizedOnRequest()
    {
        api.RendererReturns(TestImage.Png(400, 200));
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();

        var image = Image.Load(await client.GetByteArrayAsync($"/images/renderings/{hash}?width=100&format=jpg&quality=75"));

        image.Size().Should().Be(new Size(100, 50));
    }

    [Theory]
    [InlineData(60, 1423, 60, 1423)]
    [InlineData(400, 200, 400, 200)]
    [InlineData(600, 700, 600, 700)]
    [InlineData(700, 400, 600, 343)]
    [InlineData(1440, 100, 600, 42)]
    public async Task Rendering_ShouldOnlyBeShrunk(int width, int height, int expectedWidth, int expectedHeight)
    {
        api.RendererReturns(TestImage.Png(width, height));
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();

        var response = await client.GetAsync($"/images/renderings/{hash}?width=600&format=jpg&quality=75");

        response.Content.Headers.ContentType!.MediaType.Should().Be("image/jpeg");
        Image.Load(await response.Content.ReadAsByteArrayAsync()).Size().Should().Be(new Size(expectedWidth, expectedHeight));
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError, "error")]
    [InlineData(HttpStatusCode.OK, "")]
    public async Task Rendering_ShouldBeRetried_AfterTheRendererFailed(HttpStatusCode status, string body)
    {
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();

        api.Renderer.Respond = _ => new HttpResponseMessage(status) { Content = new StringContent(body) };
        await client.GetAsync($"/images/renderings/{hash}").ShouldReturn(HttpStatusCode.NotFound);

        api.RendererReturns(TestImage.Png(10, 10));
        await client.GetAsync($"/images/renderings/{hash}").ShouldReturn(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Rendering_ShouldNotExistForABook()
    {
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload(await UniqueBlueprint.EncodeBook("Book",
            new FactorioApi.BlueprintEnvelope { Blueprint = UniqueBlueprint.Create() }));

        await client.GetAsync($"/images/renderings/{hash}").ShouldReturn(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task DeleteRendering_ShouldRequireAnAdministrator()
    {
        api.RendererReturns(TestImage.Png(10, 10));
        var (client, _) = await api.CreateUser();
        var (admin, _) = await api.CreateUser(Role.Administrator);
        var hash = await client.CreatePayload();
        await client.GetAsync($"/images/renderings/{hash}").ShouldReturn(HttpStatusCode.OK);

        var blob = api.Blobs.GetBlobContainerClient("data").GetBlobClient($"renderings/{hash}");

        await api.CreateClient().DeleteAsync($"/payloads/{hash}/rendering").ShouldReturn(HttpStatusCode.Unauthorized);
        await client.DeleteAsync($"/payloads/{hash}/rendering").ShouldReturn(HttpStatusCode.Forbidden);
        (await blob.ExistsAsync()).Value.Should().BeTrue();

        await admin.DeleteAsync($"/payloads/{hash}/rendering").ShouldReturn(HttpStatusCode.NoContent);
        (await blob.ExistsAsync()).Value.Should().BeFalse();
    }
}
