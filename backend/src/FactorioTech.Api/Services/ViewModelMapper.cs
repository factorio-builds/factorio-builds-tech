using FactorioTech.Api.ViewModels;
using FactorioTech.Core;
using FactorioTech.Core.Domain;
using Microsoft.AspNetCore.Mvc;
using System.Diagnostics;

namespace FactorioTech.Api.Services;

public static class ViewModelMapper
{
    public static UsersModel ToViewModel(this IReadOnlyCollection<User> users) =>
        new()
        {
            Users = users.Select(ToViewModel),
            Count = users.Count,
        };

    public static FullUserModel ToViewModel(this User user) =>
        new()
        {
            Username = user.UserName,
            DisplayName = user.DisplayName,
            RegisteredAt = user.RegisteredAt,
        };

    public static BuildsModel ToViewModel(this IReadOnlyCollection<Build> builds,
        IUrlHelper urlHelper, BuildsQueryParams query, bool hasMore, int totalCount) =>
        new()
        {
            Links = urlHelper.BuildLinks(builds, query, hasMore),
            Builds = builds.Select(b => b.ToThinViewModel(urlHelper, includeDescription: false)),
            CurrentCount = builds.Count,
            TotalCount = totalCount,
        };

    public static ThinBuildModel ToThinViewModel(this Build build, IUrlHelper urlHelper,
        bool includeDescription = true) =>
        new()
        {
            Links = urlHelper.BuildThinLinks(build),
            Slug = build.Slug,
            CreatedAt = build.CreatedAt,
            UpdatedAt = build.UpdatedAt,
            Icons = build.Icons,
            Title = build.Title,
            Description = includeDescription ? build.Description : null,
            Owner = build.Owner?.ToViewModel() ?? new ThinUserModel { Username = build.OwnerSlug },
            LatestType = build.LatestType,
            LatestGameVersion = Version.Parse(build.LatestGameVersion),
            Tags = build.Tags,
        };

    public static FullBuildModel ToFullViewModel(this Build build, IUrlHelper urlHelper,
        PayloadGraph payload, bool currentUserIsFollower, bool includeEncoded) =>
        new()
        {
            Links = urlHelper.BuildFullLinks(build, currentUserIsFollower),
            Slug = build.Slug,
            CreatedAt = build.CreatedAt,
            UpdatedAt = build.UpdatedAt,
            Icons = build.Icons,
            Title = build.Title,
            Description = build.Description,
            LatestType = build.LatestType,
            LatestGameVersion = Version.Parse(build.LatestGameVersion),
            LatestVersion = build.LatestVersion?.ToFullViewModel(urlHelper, payload, includeEncoded) ?? throw new ArgumentNullException(nameof(build.LatestVersion)),
            Tags = build.Tags,
            Owner = build.Owner?.ToViewModel() ?? throw new ArgumentNullException(nameof(build.Owner)),
        };

    public static VersionsModel ToViewModel(this IReadOnlyCollection<BuildVersion> versions, IUrlHelper urlHelper) =>
        new()
        {
            Count = versions.Count,
            Versions = versions.Select(v => v.ToThinViewModel(urlHelper)),
        };

    public static ThinVersionModel ToThinViewModel(this BuildVersion version, IUrlHelper urlHelper) =>
        new()
        {
            Links = urlHelper.BuildLinks(version),
            Id = version.VersionId,
            Hash = version.Hash,
            Type = version.Type,
            CreatedAt = version.CreatedAt,
            Name = version.Name,
            Description = version.Description,
        };

    public static FullVersionModel ToFullViewModel(this BuildVersion version, IUrlHelper urlHelper,
        PayloadGraph payload, bool includeEncoded) =>
        new()
        {
            Links = urlHelper.BuildLinks(version),
            Id = version.VersionId,
            Hash = version.Hash,
            Type = version.Type,
            CreatedAt = version.CreatedAt,
            Name = version.Name,
            Description = version.Description,
            Payload = includeEncoded
                ? payload.ToViewModel(urlHelper, version.Payload?.Encoded
                    ?? throw new ArgumentNullException(nameof(version.Payload)))
                : payload.ToViewModelWithoutEncoded(urlHelper, includeChildren: false),
        };

    /// <summary>
    ///     Maps a payload without the children of a book.
    /// </summary>
    public static PayloadModelBase ToViewModel(this PayloadGraph payload, IUrlHelper urlHelper, string encoded) =>
        payload.ToViewModel(urlHelper, _ => encoded, includeChildren: false);

    /// <summary>
    ///     Maps a payload with all of its descendants, whose encoded strings must be in <paramref name="encodedByHash" />.
    /// </summary>
    public static PayloadModelBase ToViewModel(this PayloadGraph payload, IUrlHelper urlHelper,
        IReadOnlyDictionary<Hash, string> encodedByHash) =>
        payload.ToViewModel(urlHelper, hash => encodedByHash[hash], includeChildren: true);

    /// <summary>
    ///     Maps a payload without any encoded strings.
    /// </summary>
    public static PayloadModelBase ToViewModelWithoutEncoded(this PayloadGraph payload, IUrlHelper urlHelper, bool includeChildren) =>
        payload.ToViewModel(urlHelper, _ => null, includeChildren);

    private static PayloadModelBase ToViewModel(this PayloadGraph payload, IUrlHelper urlHelper,
        Func<Hash, string?> getEncoded, bool includeChildren) =>
        payload.Type switch
        {
            PayloadType.Blueprint => new BlueprintPayloadModel
            {
                Links = urlHelper.BuildLinks(payload),
                Hash = payload.Hash,
                Type = payload.Type,
                GameVersion = payload.GameVersion,
                Encoded = getEncoded(payload.Hash),
                Label = payload.Label,
                Description = payload.Description,
                Icons = payload.Icons,
                Entities = payload.Entities ?? throw new ArgumentNullException(nameof(payload.Entities)),
                Tiles = payload.Tiles ?? throw new ArgumentNullException(nameof(payload.Tiles)),
            },
            PayloadType.Book => new BookPayloadModel
            {
                Links = urlHelper.BuildLinks(payload),
                Hash = payload.Hash,
                Type = payload.Type,
                GameVersion = payload.GameVersion,
                Encoded = getEncoded(payload.Hash),
                Label = payload.Label,
                Description = payload.Description,
                Icons = payload.Icons,
                Children = includeChildren
                    ? payload.Children?.Select(c => c.ToViewModel(urlHelper, getEncoded, true)) ?? Enumerable.Empty<PayloadModelBase>()
                    : null,
            },
            _ => throw new ArgumentOutOfRangeException(nameof(payload.Type)),
        };

    public static ProblemDetails ToProblem<T>(this T result) =>
        new()
        {
            Type = result?.GetType().Name ?? "unknown",
            Extensions =
            {
                { "traceId", Activity.Current?.Id },
                { "details", result },
            },
        };
}
