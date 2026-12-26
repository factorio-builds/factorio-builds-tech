using NodaTime;
using NpgsqlTypes;
using System.ComponentModel.DataAnnotations;
using System.Linq.Expressions;

namespace FactorioTech.Core.Domain;

public class Build
{
    [Key]
    public Guid BuildId { get; init; }

    [Required]
    public Guid OwnerId { get; init; }

    [Required]
    public Instant CreatedAt { get; init; }

    [Required]
    public Instant UpdatedAt { get; private set; }

    [Required]
    [MaxLength(100)]
    public string Slug { get; init; }

    [Required]
    [MaxLength(100)]
    public string Title { get; private set; }

    public string? Description { get; private set; }

    // denormalized data for better query performance

    [Required]
    [MaxLength(100)]
    public string NormalizedSlug { get; init; }

    [Required]
    [MaxLength(100)]
    public string OwnerSlug { get; init; }

    [Required]
    [MaxLength(100)]
    public string NormalizedOwnerSlug { get; init; }

    [Required]
    [MaxLength(16)]
    public string LatestGameVersion { get; private set; }

    [Required]
    public PayloadType LatestType { get; private set; }

    [Required]
    public IEnumerable<GameIcon> Icons { get; private set; }

    [Required]
    public string[] Tags { get; private set; }

    [Required]
    public ImageMeta CoverMeta { get; private set; }

    // navigation properties -> will be null if not included explicitly

    public BuildVersion? LatestVersion { get; private set; }
    public Guid? LatestVersionId { get; private set; }
    public User? Owner { get; init; }
    public IEnumerable<User>? Followers { get; init; }
    public NpgsqlTsVector? SearchVector { get; init; }

    // denormalized -> kept up to date by the FollowerService

    public int FollowerCount { get; init; }

    public Build(
        Guid buildId,
        User owner,
        Instant createdAt, Instant updatedAt,
        string slug,
        IEnumerable<string> tags,
        string title,
        string? description,
        ImageMeta coverMeta)
    {
        BuildId = buildId;
        OwnerId = owner.Id;
        OwnerSlug = owner.UserName;
        NormalizedOwnerSlug = owner.NormalizedUserName;
        CreatedAt = createdAt;
        UpdatedAt = updatedAt;
        Slug = slug;
        NormalizedSlug = slug.ToUpperInvariant();
        Title = title;
        Description = description;
        LatestGameVersion = "0.0.0.0";
        LatestType = PayloadType.Blueprint;
        Icons = Array.Empty<GameIcon>();
        Tags = tags.Distinct().ToArray();
        CoverMeta = coverMeta;
    }

    /// <summary>
    ///     A build for a list: without <see cref="Description"/> and <see cref="SearchVector"/>, which are most of
    ///     a row's bytes and which no list shows. Both are null even if the build has them, so such a build is only
    ///     for reading. EF doesn't track it. Never attach it to a context: saving it would delete the description.
    /// </summary>
    public static readonly Expression<Func<Build, Build>> ListItem = b => new Build
    {
        BuildId = b.BuildId,
        OwnerId = b.OwnerId,
        CreatedAt = b.CreatedAt,
        UpdatedAt = b.UpdatedAt,
        Slug = b.Slug,
        Title = b.Title,
        NormalizedSlug = b.NormalizedSlug,
        OwnerSlug = b.OwnerSlug,
        NormalizedOwnerSlug = b.NormalizedOwnerSlug,
        LatestGameVersion = b.LatestGameVersion,
        LatestType = b.LatestType,
        Icons = b.Icons,
        Tags = b.Tags,
        CoverMeta = b.CoverMeta,
        LatestVersionId = b.LatestVersionId,
        FollowerCount = b.FollowerCount,
    };

#pragma warning disable 8618 // required for EF
    private Build() { }
#pragma warning restore 8618

    public void UpdateLatestVersion(BuildVersion version)
    {
        UpdatedAt = version.CreatedAt;
        LatestVersion = version;
        LatestVersionId = version.VersionId;
        LatestGameVersion = version.GameVersion.ToString(4);
        LatestType = version.Type;
        Icons = version.Icons;
    }

    public void ClearLatestVersion()
    {
        LatestVersion = null;
        LatestVersionId = null;
    }

    public void UpdateDetails(Instant now, string? title, string? description, IEnumerable<string>? tags, ImageMeta? coverMeta)
    {
        if (title != null)
        {
            Title = title.Trim();
        }

        if (description != null)
        {
            Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        }

        if (tags != null)
        {
            Tags = tags.Distinct().ToArray();
        }

        if (coverMeta != null)
        {
            CoverMeta = coverMeta;
        }

        UpdatedAt = now;
    }
}