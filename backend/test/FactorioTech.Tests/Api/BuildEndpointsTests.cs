using FactorioTech.Core.Domain;
using FactorioTech.Core.Services;
using FactorioTech.Tests.Helpers;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SixLabors.ImageSharp;
using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using Xunit;
using static FactorioTech.Tests.Api.ApiClientExtensions;

namespace FactorioTech.Tests.Api;

[Collection(ApiCollection.Name)]
[Trait("Type", "Slow")]
public class BuildEndpointsTests
{
    private readonly ApiFixture api;

    public BuildEndpointsTests(ApiFixture api)
    {
        this.api = api;
        api.Renderer.Reset();
    }

    [Fact]
    public async Task CreateBuild_ShouldPublishTheBuildWithItsCover()
    {
        var (client, user) = await api.CreateUser();
        var hash = await client.CreatePayload(await UniqueBlueprint.Encode("Balancer"));

        var response = await client.PostAsync("/builds", BuildForm(hash, "balancer", "Balancer 4x4"));
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        response.Headers.Location.Should().Be($"https://api.test/builds/{user.UserName}/balancer");

        var build = await api.CreateClient().GetAsync(response.Headers.Location).ShouldReturn(HttpStatusCode.OK);
        build.GetProperty("slug").GetString().Should().Be("balancer");
        build.GetProperty("title").GetString().Should().Be("Balancer 4x4");
        build.GetProperty("description").GetString().Should().Be("A *description*");
        build.GetProperty("latest_type").GetString().Should().Be("blueprint");
        build.GetProperty("latest_game_version").GetString().Should().Be("1.0.0.0");
        build.GetProperty("tags").EnumerateArray().Select(t => t.GetString()).Should().Equal("/belt/balancer");
        build.GetProperty("owner").GetProperty("username").GetString().Should().Be(user.UserName);
        build.GetProperty("icons")[0].GetProperty("name").GetString().Should().Be("spidertron");
        build.GetProperty("latest_version").GetProperty("payload").GetProperty("hash").GetString().Should().Be(hash);

        // the 1200x600 upload is resized to fit 800x800
        var cover = Image.Load(await api.CreateClient().GetByteArrayAsync(build.Link("cover")));
        cover.Size().Should().Be(new Size(800, 400));
    }

    [Fact]
    public async Task Build_ShouldOnlyLackTheEncodedString_WhenItIsNotIncluded()
    {
        var (client, user) = await api.CreateUser();
        var encoded = await UniqueBlueprint.Encode("Balancer");
        var hash = await client.CreatePayload(encoded);
        (await client.PostAsync("/builds", BuildForm(hash, "balancer", "Balancer 4x4")))
            .StatusCode.Should().Be(HttpStatusCode.Created);

        var url = $"/builds/{user.UserName}/balancer";
        var full = await api.CreateClient().GetStringAsync(url);
        var without = await api.CreateClient().GetStringAsync($"{url}?include_encoded=false");

        full.Should().Contain("\"encoded\":");
        without.Should().NotContain("\"encoded\":");
        without.Should().Be(Regex.Replace(full, "\"encoded\":\"[^\"]*\",?", ""));
    }

    [Theory]
    [InlineData(100)]
    [InlineData(200)]
    [InlineData(300)]
    [InlineData(400)]
    [InlineData(500)]
    [InlineData(600)]
    [InlineData(700)]
    [InlineData(800)]
    public async Task Cover_ShouldBeResized_ToTheSizesOfTheWebsite(int width)
    {
        var (client, _) = await api.CreateUser();
        var build = await client.CreateBuild();

        var response = await client.GetAsync($"{build.Link("cover")}?width={width}&format=jpg&quality=75");

        response.Content.Headers.ContentType!.MediaType.Should().Be("image/jpeg");
        Image.Load(await response.Content.ReadAsByteArrayAsync()).Size().Should().Be(new Size(width, width / 2));
    }

    [Theory]
    [InlineData("width=12000")]
    [InlineData("width=12000&format=jpg&quality=75")]
    [InlineData("width=900&format=jpg&quality=75")]
    [InlineData("width=550&format=jpg&quality=75")]
    [InlineData("width=0&format=jpg&quality=75")]
    [InlineData("width=0500&format=jpg&quality=75")]
    [InlineData("width=500")]
    [InlineData("width=500&format=bmp&quality=75")]
    [InlineData("width=500&format=jpg&quality=100")]
    [InlineData("width=500&format=jpg&quality=75&height=12000")]
    [InlineData("width=500&width=12000&format=jpg&quality=75")]
    public async Task Cover_ShouldBeTheStoredImage_ForAnyOtherSize(string query)
    {
        var (client, _) = await api.CreateUser();
        var build = await client.CreateBuild();
        var stored = await client.GetByteArrayAsync(build.Link("cover"));

        var image = await client.GetByteArrayAsync($"{build.Link("cover")}?{query}");

        image.Should().Equal(stored);
    }

    [Fact]
    public async Task Cover_ShouldNotBeEnlarged_WhenItIsNarrow()
    {
        var (client, _) = await api.CreateUser();
        var form = BuildForm(await client.CreatePayload(), cover: TestImage.Png(60, 1440));
        var build = await client.PostAsync("/builds", form).ShouldReturn(HttpStatusCode.Created);

        // the website requests at least 100 px, even if the cover is narrower
        var cover = await client.GetByteArrayAsync($"{build.Link("cover")}?width=100&format=jpg&quality=75");

        Image.Load(cover).Size().Should().Be(new Size(33, 800));
    }

    [Fact]
    public async Task CreateBuild_ShouldCropTheCover()
    {
        var (client, _) = await api.CreateUser();
        var image = TestImage.Png(1200, 600, marked: new Rectangle(100, 50, 300, 200));
        var form = BuildForm(await client.CreatePayload(), cover: image)
            .With("cover.crop.x", "100").With("cover.crop.y", "50")
            .With("cover.crop.width", "300").With("cover.crop.height", "200");

        var build = await client.PostAsync("/builds", form).ShouldReturn(HttpStatusCode.Created);

        var cover = await client.GetByteArrayAsync(build.Link("cover"));
        TestImage.IsAllMarked(cover).Should().BeTrue();
        Image.Load(cover).Size().Should().Be(new Size(800, 533));
    }

    [Fact]
    public async Task CreateBuild_ShouldKeepOnlyTheFirstFrame_OfAnAnimatedCover()
    {
        var (client, _) = await api.CreateUser();
        var form = BuildForm(await client.CreatePayload(), cover: TestImage.AnimatedGif(1200, 600, frames: 5));

        var build = await client.PostAsync("/builds", form).ShouldReturn(HttpStatusCode.Created);

        var cover = Image.Load(await client.GetByteArrayAsync(build.Link("cover")));
        cover.Frames.Count.Should().Be(1);
        cover.Size().Should().Be(new Size(800, 400));
    }

    [Fact]
    public async Task CreateBuild_ShouldRejectACover_WithTooManyPixels()
    {
        var (client, _) = await api.CreateUser();
        var form = BuildForm(await client.CreatePayload(), cover: TestImage.Png(8001, 8000));

        var response = await client.PostAsync("/builds", form);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).Should().Contain("too large");
    }

    [Fact]
    public async Task SaveCroppedCover_ShouldAcceptADownload_ThatCanBeReadOnlyOnce()
    {
        var compressed = new MemoryStream();
        await using (var zlib = new ZLibStream(compressed, CompressionLevel.Fastest, leaveOpen: true))
            await zlib.WriteAsync(TestImage.Png(1200, 600));
        compressed.Position = 0;
        await using var download = new ZLibStream(compressed, CompressionMode.Decompress);
        using var scope = api.Services.CreateScope();

        await using var cover = await scope.ServiceProvider.GetRequiredService<ImageService>().SaveCroppedCover(download);

        cover.Meta.Width.Should().Be(800);
        cover.Meta.Height.Should().Be(400);
    }

    [Fact]
    public async Task CreateBuild_ShouldUseTheRenderingAsCover()
    {
        api.RendererReturns(TestImage.Png(640, 320));
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();

        var build = await client.PostAsync("/builds", BuildFormWithoutCover(hash).With("cover.hash", hash)).ShouldReturn(HttpStatusCode.Created);

        var cover = Image.Load(await client.GetByteArrayAsync(build.Link("cover")));
        cover.Size().Should().Be(new Size(800, 400));
    }

    [Fact]
    public async Task CreateBuild_ShouldRejectTheRenderingAsCover_WhenItCantBeRendered()
    {
        api.Renderer.Respond = _ => new HttpResponseMessage(HttpStatusCode.InternalServerError);
        var (client, _) = await api.CreateUser();
        var hash = await client.CreatePayload();

        await client.PostAsync("/builds", BuildFormWithoutCover(hash).With("cover.hash", hash)).ShouldReturn(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task CreateBuild_ShouldRejectAFileThatIsNotAnImage()
    {
        var (client, _) = await api.CreateUser();
        var form = BuildForm(await client.CreatePayload(), cover: Encoding.UTF8.GetBytes("not an image"));

        await client.PostAsync("/builds", form).ShouldReturn(HttpStatusCode.BadRequest);
    }

    [Theory]
    [InlineData("ab", "My build", "/belt/balancer", "too short")]
    [InlineData("not a slug", "My build", "/belt/balancer", "spaces")]
    [InlineData("admin", "My build", "/belt/balancer", "blocked")]
    [InlineData("my-build", "ab", "/belt/balancer", "short title")]
    [InlineData("my-build", "My build", "/belt/unknown", "unknown tag")]
    public async Task CreateBuild_ShouldRejectInvalidValues(string slug, string title, string tag, string because)
    {
        var (client, _) = await api.CreateUser();
        var form = BuildForm(await client.CreatePayload(), slug, title, tags: new[] { tag });

        var response = await client.PostAsync("/builds", form);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest, because);
    }

    [Theory]
    [InlineData(20_000, HttpStatusCode.Created)]
    [InlineData(20_001, HttpStatusCode.BadRequest)]
    public async Task CreateBuild_ShouldLimitTheLengthOfTheDescription(int length, HttpStatusCode expected)
    {
        var (client, _) = await api.CreateUser();
        var form = BuildFormWithoutCover(await client.CreatePayload(), description: new string('a', length))
            .WithCoverFile(TestImage.Png(200, 100));

        await client.PostAsync("/builds", form).ShouldReturn(expected);
    }

    [Theory]
    [InlineData(20_000, HttpStatusCode.OK)]
    [InlineData(20_001, HttpStatusCode.BadRequest)]
    public async Task EditDetails_ShouldLimitTheLengthOfTheDescription(int length, HttpStatusCode expected)
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild();

        await client.PatchAsync($"/builds/{user.UserName}/my-build",
            new MultipartFormDataContent().With("description", new string('a', length))).ShouldReturn(expected);
    }

    [Fact]
    public async Task CreateBuild_ShouldRejectAnUnknownPayload()
    {
        var (client, _) = await api.CreateUser();

        var problem = await client.PostAsync("/builds", BuildForm(Hash.Compute(Guid.NewGuid().ToString()).ToString()))
            .ShouldReturn(HttpStatusCode.BadRequest);

        problem.GetProperty("type").GetString().Should().Be("PayloadNotFound");
    }

    [Fact]
    public async Task CreateBuild_ShouldRejectAPayloadThatIsAlreadyPublished()
    {
        var encoded = await UniqueBlueprint.Encode();
        var (first, _) = await api.CreateUser();
        await first.CreateBuild(encoded: encoded);

        var (second, _) = await api.CreateUser();
        var problem = await second.PostAsync("/builds", BuildForm(await second.CreatePayload(encoded)))
            .ShouldReturn(HttpStatusCode.Conflict);

        problem.GetProperty("type").GetString().Should().Be("DuplicateHash");
    }

    [Fact]
    public async Task CreateBuild_ShouldRejectASlugThatTheUserAlreadyUses()
    {
        var (client, _) = await api.CreateUser();
        await client.CreateBuild("taken");

        var problem = await client.PostAsync("/builds", BuildForm(await client.CreatePayload(), "TAKEN"))
            .ShouldReturn(HttpStatusCode.Conflict);

        problem.GetProperty("type").GetString().Should().Be("DuplicateSlug");
    }

    [Fact]
    public async Task Mutations_ShouldRequireALogin()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var url = $"/builds/{user.UserName}/my-build";
        var client = api.CreateClient();

        var responses = new[]
        {
            await client.PostAsync("/builds", new MultipartFormDataContent()),
            await client.PatchAsync(url, new MultipartFormDataContent()),
            await client.DeleteAsync(url),
            await client.PostAsync($"{url}/versions", new MultipartFormDataContent()),
            await client.PutAsync($"{url}/followers", null),
            await client.DeleteAsync($"{url}/followers"),
        };

        responses.Should().OnlyContain(r => r.StatusCode == HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task UnknownBuild_ShouldNotBeFound()
    {
        var (client, _) = await api.CreateUser(Role.Administrator);
        const string url = "/builds/nobody/nothing";

        var responses = new[]
        {
            await client.GetAsync(url),
            await client.GetAsync($"{url}/versions"),
            await client.GetAsync($"{url}/followers"),
            await client.PutAsync($"{url}/followers", null),
            await client.DeleteAsync($"{url}/followers"),
            await client.PatchAsync(url, new MultipartFormDataContent().With("title", "New title")),
            await client.DeleteAsync(url),
            await client.PostAsync($"{url}/versions", VersionForm(await client.CreatePayload(), Guid.NewGuid())),
        };

        responses.Should().OnlyContain(r => r.StatusCode == HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task EditDetails_ShouldOnlyChangeTheGivenValues()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild(tags: new[] { "/belt/balancer", "/power/solar" });

        var edited = await client.PatchAsync($"/builds/{user.UserName}/my-build",
            new MultipartFormDataContent().With("title", "New title")).ShouldReturn(HttpStatusCode.OK);
        edited.GetProperty("description").GetString().Should().Be("A *description*");

        var build = await client.GetAsync($"/builds/{user.UserName}/my-build").ShouldReturn(HttpStatusCode.OK);
        build.GetProperty("title").GetString().Should().Be("New title");
        build.GetProperty("description").GetString().Should().Be("A *description*");
        build.GetProperty("tags").GetArrayLength().Should().Be(2);
    }

    [Fact]
    public async Task EditDetails_ShouldReplaceTheCover()
    {
        var (client, user) = await api.CreateUser();
        var before = await client.CreateBuild();

        var after = await client.PatchAsync($"/builds/{user.UserName}/my-build",
            new MultipartFormDataContent().WithCoverFile(TestImage.Png(200, 100))).ShouldReturn(HttpStatusCode.OK);

        after.Link("cover").Should().NotBe(before.Link("cover"));
        await client.GetAsync(after.Link("cover")).ShouldReturn(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Cover_ShouldNotBeDownloadedAgain_WhenTheBrowserHasIt()
    {
        var (client, _) = await api.CreateUser();
        var build = await client.CreateBuild();
        var url = $"{build.Link("cover")}?width=500&format=jpg&quality=75";
        var first = await client.GetAsync(url);

        // the entity tag has the time at which the image was resized, in seconds
        await Task.Delay(TimeSpan.FromSeconds(1.1));
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.IfNoneMatch.Add(first.Headers.ETag!);
        var second = await client.SendAsync(request);

        first.StatusCode.Should().Be(HttpStatusCode.OK);
        second.StatusCode.Should().Be(HttpStatusCode.NotModified);
    }

    [Fact]
    public async Task EditDetails_ShouldBeForbiddenForOtherUsers()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var (other, _) = await api.CreateUser();
        var url = $"/builds/{user.UserName}/my-build";

        await other.PatchAsync(url, new MultipartFormDataContent().With("title", "Hijacked"))
            .ShouldReturn(HttpStatusCode.Forbidden);

        var build = await owner.GetAsync(url).ShouldReturn(HttpStatusCode.OK);
        build.GetProperty("title").GetString().Should().Be("My build");
    }

    [Fact]
    public async Task EditDetails_ShouldBeAllowedForModerators()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var (moderator, _) = await api.CreateUser(Role.Moderator);

        var build = await moderator.PatchAsync($"/builds/{user.UserName}/my-build",
            new MultipartFormDataContent().With("title", "Moderated")).ShouldReturn(HttpStatusCode.OK);

        build.GetProperty("title").GetString().Should().Be("Moderated");
    }

    [Fact]
    public async Task AddVersion_ShouldBecomeTheLatestVersion()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild();
        var hash = await client.CreatePayload();

        var added = await client.PostAsync($"/builds/{user.UserName}/my-build/versions",
            VersionForm(hash, await LatestVersionId(user))).ShouldReturn(HttpStatusCode.Created);
        added.GetProperty("description").GetString().Should().Be("A *description*");

        var build = await client.GetAsync($"/builds/{user.UserName}/my-build").ShouldReturn(HttpStatusCode.OK);
        build.GetProperty("latest_version").GetProperty("hash").GetString().Should().Be(hash);

        var versions = await client.GetAsync($"/builds/{user.UserName}/my-build/versions").ShouldReturn(HttpStatusCode.OK);
        versions.GetProperty("count").GetInt32().Should().Be(2);
        versions.GetProperty("versions")[1].GetProperty("hash").GetString().Should().Be(hash);
    }

    [Fact]
    public async Task AddVersion_ShouldBePossible_WithWhatTheApiReturns()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild();
        var build = await client.GetAsync($"/builds/{user.UserName}/my-build").ShouldReturn(HttpStatusCode.OK);
        var hash = await client.CreatePayload();

        var previous = build.GetProperty("latest_version").GetProperty("id").GetGuid();

        await client.PostAsync($"/builds/{user.UserName}/my-build/versions", VersionForm(hash, previous))
            .ShouldReturn(HttpStatusCode.Created);
    }

    [Fact]
    public async Task AddVersion_ShouldBeRejected_WhenAnotherVersionWasAddedMeanwhile()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild();

        var problem = await client.PostAsync($"/builds/{user.UserName}/my-build/versions",
            VersionForm(await client.CreatePayload(), Guid.NewGuid())).ShouldReturn(HttpStatusCode.BadRequest);

        problem.GetProperty("type").GetString().Should().Be("UnexpectedParentVersion");
    }

    [Fact]
    public async Task AddVersion_ShouldBeForbiddenForOtherUsers()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var (other, _) = await api.CreateUser();
        var url = $"/builds/{user.UserName}/my-build/versions";

        await other.PostAsync(url, VersionForm(await other.CreatePayload(), await LatestVersionId(user)))
            .ShouldReturn(HttpStatusCode.Forbidden);

        var versions = await owner.GetAsync(url).ShouldReturn(HttpStatusCode.OK);
        versions.GetProperty("count").GetInt32().Should().Be(1);
    }

    [Fact]
    public async Task AddFavorite_ShouldAddTheUserOnce()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var (fan, fanUser) = await api.CreateUser();
        var url = $"/builds/{user.UserName}/my-build/followers";

        var added = await fan.PutAsync(url, null).ShouldReturn(HttpStatusCode.OK);
        var repeated = await fan.PutAsync(url, null).ShouldReturn(HttpStatusCode.OK);

        added.GetProperty("count").GetInt32().Should().Be(1);
        repeated.GetProperty("count").GetInt32().Should().Be(1);

        var followers = await fan.GetAsync(url).ShouldReturn(HttpStatusCode.OK);
        followers.GetProperty("count").GetInt32().Should().Be(1);
        followers.GetProperty("users")[0].GetProperty("username").GetString().Should().Be(fanUser.UserName);
    }

    [Fact]
    public async Task RemoveFavorite_ShouldOnlyRemoveTheUser()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var (fan, _) = await api.CreateUser();
        var url = $"/builds/{user.UserName}/my-build/followers";
        await owner.PutAsync(url, null).ShouldReturn(HttpStatusCode.OK);
        await fan.PutAsync(url, null).ShouldReturn(HttpStatusCode.OK);

        var removed = await fan.DeleteAsync(url).ShouldReturn(HttpStatusCode.OK);
        var repeated = await fan.DeleteAsync(url).ShouldReturn(HttpStatusCode.OK);

        removed.GetProperty("count").GetInt32().Should().Be(1);
        repeated.GetProperty("count").GetInt32().Should().Be(1);

        var followers = await fan.GetAsync(url).ShouldReturn(HttpStatusCode.OK);
        followers.GetProperty("count").GetInt32().Should().Be(1);
        followers.GetProperty("users")[0].GetProperty("username").GetString().Should().Be(user.UserName);
    }

    [Fact]
    public async Task Links_ShouldOfferToAddOrRemoveTheFavorite()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild();
        var url = $"/builds/{user.UserName}/my-build";

        var before = await client.GetAsync(url).ShouldReturn(HttpStatusCode.OK);
        await client.PutAsync($"{url}/followers", null).ShouldReturn(HttpStatusCode.OK);
        var after = await client.GetAsync(url).ShouldReturn(HttpStatusCode.OK);

        before.LinkNames().Should().Contain("add_favorite").And.NotContain("remove_favorite");
        after.LinkNames().Should().Contain("remove_favorite").And.NotContain("add_favorite");
    }

    [Fact]
    public async Task DeleteBuild_ShouldRequireAnAdministrator()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var (moderator, _) = await api.CreateUser(Role.Moderator);
        var url = $"/builds/{user.UserName}/my-build";

        await owner.DeleteAsync(url).ShouldReturn(HttpStatusCode.Forbidden);
        await moderator.DeleteAsync(url).ShouldReturn(HttpStatusCode.Forbidden);
        await owner.GetAsync(url).ShouldReturn(HttpStatusCode.OK);
    }

    [Fact]
    public async Task DeleteBuild_ShouldDeleteTheBuild()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var (admin, _) = await api.CreateUser(Role.Administrator);
        var url = $"/builds/{user.UserName}/my-build";

        await owner.PostAsync($"{url}/versions", VersionForm(await owner.CreatePayload(), await LatestVersionId(user)))
            .ShouldReturn(HttpStatusCode.Created);
        await owner.PutAsync($"{url}/followers", null).ShouldReturn(HttpStatusCode.OK);

        await admin.DeleteAsync(url).ShouldReturn(HttpStatusCode.NoContent);

        await admin.GetAsync(url).ShouldReturn(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Links_ShouldOnlyOfferWhatTheUserMayDo()
    {
        var (owner, user) = await api.CreateUser();
        await owner.CreateBuild();
        var (admin, _) = await api.CreateUser(Role.Administrator);
        var url = $"/builds/{user.UserName}/my-build";

        (await api.CreateClient().GetAsync(url).ShouldReturn(HttpStatusCode.OK)).LinkNames()
            .Should().BeEquivalentTo("self", "versions", "followers", "cover");
        (await owner.GetAsync(url).ShouldReturn(HttpStatusCode.OK)).LinkNames()
            .Should().Contain(new[] { "edit", "add_version" }).And.NotContain("delete");
        (await admin.GetAsync(url).ShouldReturn(HttpStatusCode.OK)).LinkNames()
            .Should().Contain(new[] { "edit", "add_version", "delete" });
    }

    [Fact]
    public async Task ListBuilds_ShouldFilterByOwnerTagAndVersion()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild("balancer", "Balancer", tags: "/belt/balancer");
        await client.CreateBuild("solar", "Solar", await UniqueBlueprint.Encode(version: 281479271677952), "/power/solar");
        var url = $"/users/{user.UserName.ToUpperInvariant()}/builds";

        (await Slugs(client, url)).Should().BeEquivalentTo("balancer", "solar");
        (await Slugs(client, $"{url}?tags=/power/solar")).Should().Equal("solar");
        (await Slugs(client, $"{url}?tags=/power/solar&tags=/belt/balancer")).Should().HaveCount(2);
        (await Slugs(client, $"{url}?version=1.0")).Should().Equal("balancer");
        (await Slugs(client, "/users/nobody/builds")).Should().BeEmpty();
    }

    [Fact]
    public async Task ListBuilds_ShouldSort()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild("second", "Bbb");
        await client.CreateBuild("first", "Aaa");
        await client.CreateBuild("third", "Ccc");
        await client.PatchAsync($"/builds/{user.UserName}/second",
            new MultipartFormDataContent().With("description", "changed"));
        Task<string[]> Sorted(string field, string direction) =>
            Slugs(client, $"/users/{user.UserName}/builds?sort_field={field}&sort_direction={direction}");

        (await Sorted("title", "asc")).Should().Equal("first", "second", "third");
        (await Sorted("title", "desc")).Should().Equal("third", "second", "first");
        (await Sorted("created", "asc")).Should().Equal("second", "first", "third");
        (await Sorted("created", "desc")).Should().Equal("third", "first", "second");
        (await Sorted("updated", "asc")).Should().Equal("first", "third", "second");
        (await Sorted("updated", "desc")).Should().Equal("second", "third", "first");
    }

    [Fact]
    public async Task FollowerCount_ShouldBeReturned()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild();
        var url = $"/builds/{user.UserName}/my-build";
        await client.PutAsync($"{url}/followers", null).ShouldReturn(HttpStatusCode.OK);

        var build = await client.GetAsync(url).ShouldReturn(HttpStatusCode.OK);

        var count = build.GetProperty("_links").GetProperty("followers").GetProperty("count").GetInt32();
        count.Should().Be(1);
    }

    [Fact]
    public async Task FollowerCount_ShouldOnlyCountEachUserOnce()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild();
        var (fan, _) = await api.CreateUser();
        var url = $"/builds/{user.UserName}/my-build";
        await client.PutAsync($"{url}/followers", null).ShouldReturn(HttpStatusCode.OK);
        await client.PutAsync($"{url}/followers", null).ShouldReturn(HttpStatusCode.OK);
        await fan.PutAsync($"{url}/followers", null).ShouldReturn(HttpStatusCode.OK);
        await fan.DeleteAsync($"{url}/followers").ShouldReturn(HttpStatusCode.OK);
        await fan.DeleteAsync($"{url}/followers").ShouldReturn(HttpStatusCode.OK);

        var build = await client.GetAsync(url).ShouldReturn(HttpStatusCode.OK);

        build.GetProperty("_links").GetProperty("followers").GetProperty("count").GetInt32().Should().Be(1);
    }

    [Fact]
    public async Task ListBuilds_ShouldSortByFollowers()
    {
        var (client, user) = await api.CreateUser();
        await client.CreateBuild("popular");
        await client.CreateBuild("unknown");
        await client.PutAsync($"/builds/{user.UserName}/popular/followers", null).ShouldReturn(HttpStatusCode.OK);
        var url = $"/users/{user.UserName}/builds?sort_field=favorites";

        var descending = await Slugs(client, $"{url}&sort_direction=desc");
        var ascending = await Slugs(client, $"{url}&sort_direction=asc");

        descending.Should().Equal("popular", "unknown");
        ascending.Should().Equal("unknown", "popular");
    }

    [Fact]
    public async Task ListBuilds_ShouldSearchByPrefix()
    {
        var word = $"zz{Guid.NewGuid():N}";
        var (client, _) = await api.CreateUser();
        await client.CreateBuild("match", $"The {word} build");
        await client.CreateBuild("other", "Something else");

        (await Slugs(client, $"/builds?q={word[..12]}")).Should().Equal("match");
        (await Slugs(client, $"/builds?q={word.ToUpperInvariant()}")).Should().Equal("match");
    }

    [Fact]
    public async Task ListBuilds_ShouldLeaveOutTheDescription()
    {
        var word = $"zz{Guid.NewGuid():N}";
        var (client, user) = await api.CreateUser();
        var created = await client.CreateBuild(title: $"The {word} build");
        created.GetProperty("description").GetString().Should().Be("A *description*");

        foreach (var url in new[] { $"/builds?q={word}", $"/users/{user.UserName}/builds" })
        {
            var list = await client.GetAsync(url).ShouldReturn(HttpStatusCode.OK);
            var build = list.GetProperty("builds").EnumerateArray().Should().ContainSingle().Subject;
            build.TryGetProperty("description", out _).Should().BeFalse(url);
        }

        var details = await client.GetAsync($"/builds/{user.UserName}/my-build").ShouldReturn(HttpStatusCode.OK);
        details.GetProperty("description").GetString().Should().Be("A *description*");
    }

    [Fact]
    public async Task ListBuilds_ShouldLinkToTheOtherPages()
    {
        await using (var dbContext = api.CreateDbContext())
        {
            var owner = await new UserBuilder().Save(dbContext);
            for (var i = 0; i < 101; i++)
            {
                dbContext.Add(new Build(Guid.NewGuid(), owner, default, default, $"build-{i}",
                    Array.Empty<string>(), $"Build {i}", null, new ImageMeta("none", 1, 1, 1)));
            }

            await dbContext.SaveChangesAsync();
        }

        var client = api.CreateClient();
        var first = await client.GetAsync("/builds?sort_field=title").ShouldReturn(HttpStatusCode.OK);
        first.GetProperty("current_count").GetInt32().Should().Be(100);
        first.GetProperty("total_count").GetInt32().Should().BeGreaterThan(100);
        first.LinkNames().Should().Equal("next");

        var second = await client.GetAsync(first.Link("next")).ShouldReturn(HttpStatusCode.OK);
        second.GetProperty("current_count").GetInt32().Should().BeGreaterThan(0);
        second.LinkNames().Should().Contain("prev");
        second.Link("prev").Should().Contain("sort_field=title");
    }

    [Fact]
    public async Task ListBuilds_ShouldCountOnlyTheBuildsOfTheUser()
    {
        var (other, _) = await api.CreateUser();
        await other.CreateBuild("other", "Other");
        var (client, user) = await api.CreateUser();
        await client.CreateBuild("first", "First");
        await client.CreateBuild("second", "Second");

        var list = await client.GetAsync($"/users/{user.UserName}/builds").ShouldReturn(HttpStatusCode.OK);

        list.GetProperty("total_count").GetInt32().Should().Be(2);
    }

    [Fact]
    public async Task ListBuilds_ShouldOfferPublishingToLoggedInUsers()
    {
        var (client, user) = await api.CreateUser();

        var list = await client.GetAsync($"/users/{user.UserName}/builds").ShouldReturn(HttpStatusCode.OK);

        list.LinkNames().Should().BeEquivalentTo("create_build", "create_payload");
    }

    private static async Task<string[]> Slugs(HttpClient client, string url) =>
        (await client.GetAsync(url).ShouldReturn(HttpStatusCode.OK)).GetProperty("builds")
        .EnumerateArray().Select(b => b.GetProperty("slug").GetString()!).ToArray();

    private async Task<Guid> LatestVersionId(User owner)
    {
        await using var dbContext = api.CreateDbContext();
        return (await dbContext.Builds.SingleAsync(b => b.OwnerId == owner.Id)).LatestVersionId!.Value;
    }

    private static MultipartFormDataContent VersionForm(string hash, Guid expectedVersion) =>
        BuildForm(hash, slug: null).With("expectedPreviousVersionId", expectedVersion.ToString());
}
