using FactorioTech.Core.Data;
using FactorioTech.Core.Domain;
using FactorioTech.Core.Services;
using FactorioTech.Tests.Helpers;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using NSubstitute;
using Xunit;

namespace FactorioTech.Tests;

public class BuildsServiceTests : IClassFixture<TestDatabase>, IAsyncLifetime
{
    private readonly TestDatabase database;

    private string connectionString = null!;
    private AppDbContext dbContext = null!;
    private BuildService service = null!;

    public BuildsServiceTests(TestDatabase database) => this.database = database;

    public async Task InitializeAsync()
    {
        connectionString = await database.Create();
        dbContext = AppDbContextFactory.CreateDbContext(connectionString);
        service = new BuildService(new NullLogger<BuildService>(), dbContext, TestUtils.Tags.Value);
    }

    public async Task DisposeAsync() => await dbContext.DisposeAsync();

    [Fact]
    [Trait("Type", "Slow")]
    public async Task GetBuilds_ShouldReturnSingleBlueprint()
    {
        await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        var (builds, hasMore, totalCount) = await service.GetBuilds(
            (1, 100),
            (BuildService.SortField.Created, BuildService.SortDirection.Asc),
            Array.Empty<string>(),
            null, null, null);

        builds.Should().HaveCount(1);
        hasMore.Should().BeFalse();
        totalCount.Should().Be(1);

        builds.ElementAt(0).Slug.Should().Be("simple-book");
        builds.ElementAt(0).Title.Should().Be("Simple Blueprint Book");
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task GetBuilds_ShouldReturnMatchingTags()
    {
        var match1 = await new BuildBuilder()
            .WithOwner()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithTags("/state/early game", "/power/steam", "/belt/balancer")
            .Save(dbContext);

        var match2 = await new BuildBuilder()
            .WithOwner()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithTags("/state/mid game", "/power/nuclear", "/belt/balancer")
            .Save(dbContext);

        await new BuildBuilder()
            .WithOwner()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithTags("/state/late game (megabase)", "/power/solar")
            .Save(dbContext);

        var (builds, hasMore, totalCount) = await service.GetBuilds(
            (1, 100),
            (BuildService.SortField.Created, BuildService.SortDirection.Asc),
            new[] { "/state/early game", "/power/steam", "/belt/balancer" },
            null, null, null);

        builds.Should().HaveCount(2);
        hasMore.Should().BeFalse();
        totalCount.Should().Be(3);

        builds.ElementAt(0).BuildId.Should().Be(match1.BuildId);
        builds.ElementAt(1).BuildId.Should().Be(match2.BuildId);
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task GetBuilds_ShouldReturnFirstPageWithMore()
    {
        var match1 = await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        var match2 = await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        var (builds, hasMore, totalCount) = await service.GetBuilds(
            (1, 2),
            (BuildService.SortField.Created, BuildService.SortDirection.Asc),
            Array.Empty<string>(),
            null, null, null);

        builds.Should().HaveCount(2);
        hasMore.Should().BeTrue();
        totalCount.Should().Be(5);

        builds.ElementAt(0).BuildId.Should().Be(match1.BuildId);
        builds.ElementAt(1).BuildId.Should().Be(match2.BuildId);
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task GetBuilds_ShouldReturnSecondPage()
    {
        await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        var match1 = await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        var match2 = await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        var (builds, hasMore, totalCount) = await service.GetBuilds(
            (2, 2),
            (BuildService.SortField.Created, BuildService.SortDirection.Asc),
            Array.Empty<string>(),
            null, null, null);

        builds.Should().HaveCount(2);
        hasMore.Should().BeFalse();
        totalCount.Should().Be(4);

        builds.ElementAt(0).BuildId.Should().Be(match1.BuildId);
        builds.ElementAt(1).BuildId.Should().Be(match2.BuildId);
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task GetBuilds_ShouldLoadEverythingButTheDescriptionAndTheSearchVector()
    {
        var owner = await new UserBuilder().Save(dbContext);
        var payload = await new PayloadBuilder().WithEncoded(TestData.SimpleBlueprintEncoded).Save(dbContext);
        await service.CreateOrAddVersion(new BuildService.CreateRequest(
            owner.UserName, "test-1", "test blueprint 1", "the description", new[] { "/belt/balancer" },
            (payload.Hash, null, null, new[] { new GameIcon(IconType.Item, "transport-belt") }),
            null), new NullTempCoverHandle(), owner.ToClaimsPrincipal());
        await dbContext.Builds.ExecuteUpdateAsync(b => b.SetProperty(x => x.FollowerCount, 3));
        dbContext.ClearCache();

        var (builds, _, _) = await service.GetBuilds(
            (1, 100),
            (BuildService.SortField.Title, BuildService.SortDirection.Asc),
            Array.Empty<string>(),
            "description", null, null);

        var build = builds.Should().ContainSingle().Subject;
        build.Description.Should().BeNull();
        build.SearchVector.Should().BeNull();
        dbContext.ChangeTracker.Entries<Build>().Should().BeEmpty();

        // a new column that is missing in the list fails here
        var saved = await dbContext.Builds.AsNoTracking().SingleAsync();
        saved.Description.Should().Be("the description");
        build.Should().BeEquivalentTo(saved, options => options
            .Excluding(b => b.Description)
            .Excluding(b => b.SearchVector));
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task CreateOrAddVersion_ShouldSaveBlueprintGraph_WhenAddingANewBlueprint()
    {
        var owner = await new UserBuilder().Save(dbContext);
        var payload = await new PayloadBuilder().WithEncoded(TestData.SimpleBookEncoded).Save(dbContext);
        var request = new BuildService.CreateRequest(
            owner.UserName,
            "test-1",
            "test blueprint 1",
            "the description",
            new[] { "/belt/balancer", "/state/early game" },
            (payload.Hash, null, null, Enumerable.Empty<GameIcon>()),
            null);

        var result = await service.CreateOrAddVersion(request, new NullTempCoverHandle(), owner.ToClaimsPrincipal());

        result.Should().BeOfType<BuildService.CreateResult.Success>();

        dbContext.Builds.Should().HaveCount(1);
        dbContext.Payloads.Should().HaveCount(1);
        dbContext.Versions.Should().HaveCount(1);

        var build = ((BuildService.CreateResult.Success)result).Build;
        build.Slug.Should().Be("test-1");
        build.Title.Should().Be("test blueprint 1");
        build.Description.Should().Be("the description");
        build.CreatedAt.ToDateTimeUtc().Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromSeconds(2));
        build.UpdatedAt.Should().Be(build.CreatedAt);
        build.Tags!.Should().BeEquivalentTo("/belt/balancer", "/state/early game");
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task CreateOrAddVersion_ShouldUpdateBlueprintMetadata_WhenAddingAVersion()
    {
        var owner = await new UserBuilder().Save(dbContext);
        var payload = await new PayloadBuilder().WithEncoded(TestData.SimpleBookEncoded).Save(dbContext);
        var existingPayload = await new PayloadBuilder().WithEncoded(TestData.SimpleBlueprintEncoded).Save(dbContext);
        var existing = await new BuildBuilder().WithPayload(existingPayload).WithOwner(owner).Save(dbContext);

        var request = new BuildService.CreateRequest(
            owner.UserName,
            existing.Slug,
            "different title",
            "different description",
            new[] { "/belt/balancer", "/state/mid game", "/production/smelting" },
            (payload.Hash, null, null, Enumerable.Empty<GameIcon>()),
            existing.LatestVersionId);

        var result = await service.CreateOrAddVersion(request, new NullTempCoverHandle(), owner.ToClaimsPrincipal());
        result.Should().BeOfType<BuildService.CreateResult.Success>();

        dbContext.Builds.Should().HaveCount(1);
        dbContext.Payloads.Should().HaveCount(2);
        dbContext.Versions.Should().HaveCount(2);

        var build = ((BuildService.CreateResult.Success)result).Build;
        build.Slug.Should().Be(existing.Slug);
        build.Title.Should().Be("different title");
        build.Description.Should().Be("different description");
        build.UpdatedAt.ToDateTimeUtc().Should().BeAfter(existing.UpdatedAt.ToDateTimeUtc());
        build.Tags!.Should().BeEquivalentTo("/belt/balancer", "/state/mid game", "/production/smelting");
    }

    [Theory]
    [Trait("Type", "Slow")]
    [InlineData("simple", 1)]
    [InlineData("simp", 1)]
    [InlineData("(simple)", 1)]
    [InlineData("simple\\ & !", 1)]
    [InlineData("nothing", 0)]
    [InlineData("(", 0)]
    [InlineData("'\\:*", 0)]
    public async Task GetBuilds_ShouldAcceptAnySearchTerm(string search, int expectedCount)
    {
        await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner()
            .Save(dbContext);

        var (builds, _, _) = await service.GetBuilds(
            (1, 100),
            (BuildService.SortField.Created, BuildService.SortDirection.Asc),
            Array.Empty<string>(),
            search, null, null);

        builds.Should().HaveCount(expectedCount);
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task CreateOrAddVersion_ShouldReplaceThePreviousCover_WhenAddingAVersion()
    {
        var owner = await new UserBuilder().Save(dbContext);
        var existing = await new BuildBuilder()
            .WithPayload(b => b.WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash())
            .WithOwner(owner)
            .Save(dbContext);

        async Task<ITempCoverHandle> AddVersion(Guid? expectedVersionId, string imageId)
        {
            var payload = await new PayloadBuilder()
                .WithEncoded(TestData.SimpleBlueprintEncoded).WithRandomHash().Save(dbContext);
            var cover = Substitute.For<ITempCoverHandle>();
            cover.Meta.Returns(new ImageMeta(imageId, 1, 1, 1));

            var result = await service.CreateOrAddVersion(new BuildService.CreateRequest(
                owner.UserName, existing.Slug, "title", null, new[] { "/belt/balancer" },
                (payload.Hash, null, null, Enumerable.Empty<GameIcon>()),
                expectedVersionId), cover, owner.ToClaimsPrincipal());

            result.Should().BeOfType<BuildService.CreateResult.Success>();
            existing = ((BuildService.CreateResult.Success)result).Build;
            return cover;
        }

        await AddVersion(existing.LatestVersionId, "first");
        var second = await AddVersion(existing.LatestVersionId, "second");

        await second.Received(1).Assign(existing.BuildId, Arg.Is<ImageMeta?>(m => m!.ImageId == "first"));
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task CreateOrAddVersion_ShouldReturnDuplicateSlug_WhenAnotherRequestTakesTheSlugFirst()
    {
        var owner = await new UserBuilder().Save(dbContext);
        var payload = await new PayloadBuilder().WithRandomHash().Save(dbContext);
        await using var otherContext = AppDbContextFactory.CreateDbContext(connectionString);

        // the cover is read after the check for an existing build and before the insert
        var cover = Substitute.For<ITempCoverHandle>();
        cover.Meta.Returns(_ =>
        {
            new BuildBuilder().WithPayload(b => b.WithRandomHash()).WithOwner(owner)
                .Save(otherContext).GetAwaiter().GetResult();
            return new ImageMeta("cover", 1, 1, 1);
        });

        var result = await service.CreateOrAddVersion(new BuildService.CreateRequest(
            owner.UserName, "simple-book", "title", null, new[] { "/belt/balancer" },
            (payload.Hash, null, null, Enumerable.Empty<GameIcon>()),
            null), cover, owner.ToClaimsPrincipal());

        result.Should().BeOfType<BuildService.CreateResult.DuplicateSlug>();
        otherContext.Builds.Should().HaveCount(1);
        otherContext.Versions.Should().HaveCount(1);
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task Builds_ShouldNotShareTheSameOwnerAndSlug()
    {
        await new BuildBuilder().WithPayload(b => b.WithRandomHash()).WithOwner().Save(dbContext);
        await new BuildBuilder().WithPayload(b => b.WithRandomHash()).WithOwner().Save(dbContext);

        var update = () => dbContext.Builds
            .ExecuteUpdateAsync(b => b.SetProperty(x => x.NormalizedOwnerSlug, "SAME-OWNER"));

        (await update.Should().ThrowAsync<PostgresException>())
            .Which.SqlState.Should().Be(PostgresErrorCodes.UniqueViolation);
    }

    [Fact]
    [Trait("Type", "Slow")]
    public async Task Builds_ShouldBeReadInTheOrderOfTheirTitle_WithoutSorting()
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();

        // the planner prefers to read and sort the whole table while it is as small as here
        command.CommandText = $"""
            SET enable_seqscan = off;
            EXPLAIN {dbContext.Builds.OrderBy(b => b.Title).ToQueryString()}
            """;

        var plan = new List<string>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
            plan.Add(reader.GetString(0));

        plan.Should().Contain(line => line.Contains("Index Scan using \"IX_Builds_Title\""))
            .And.NotContain(line => line.Contains("Sort"));
    }
}
