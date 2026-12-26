using FactorioTech.Core.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using OpenIddict.EntityFrameworkCore.Models;

namespace FactorioTech.Core.Data;

public abstract class IdentityContext : IdentityDbContext<User, Role, Guid>
{
    private const string IdentitySchema = "identity";

    protected IdentityContext(DbContextOptions options)
        : base(options) {}

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        CustomizeAspNetIdentity(builder);
        CustomizeOpenIddict(builder);
    }

    private void CustomizeAspNetIdentity(ModelBuilder builder)
    {
        builder.Entity<User>().ToTable(nameof(Users), IdentitySchema);
        builder.Entity<Role>().ToTable(nameof(Roles), IdentitySchema);

        builder.Entity<IdentityRoleClaim<Guid>>().ToTable(nameof(RoleClaims), IdentitySchema);
        builder.Entity<IdentityUserClaim<Guid>>().ToTable(nameof(UserClaims), IdentitySchema);
        builder.Entity<IdentityUserLogin<Guid>>().ToTable(nameof(UserLogins), IdentitySchema);
        builder.Entity<IdentityUserRole<Guid>>().ToTable(nameof(UserRoles), IdentitySchema);
        builder.Entity<IdentityUserToken<Guid>>().ToTable(nameof(UserTokens), IdentitySchema);

        builder.Entity<User>(entity =>
        {
            entity.Property(e => e.Id).HasColumnName("UserId");
            entity.Property(e => e.UserName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.NormalizedUserName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.Email).IsRequired();
            entity.Property(e => e.NormalizedEmail).IsRequired();
        });

        builder.Entity<Role>(entity =>
        {
            entity.Property(e => e.Id).HasColumnName("RoleId");
            entity.Property(e => e.Name).IsRequired();
            entity.Property(e => e.NormalizedName).IsRequired();

            entity.HasData(new Role
            {
                Id = Guid.Parse("52a39ea9-ab54-40ab-8ee0-98c069504f69"),
                Name = "Moderator",
                NormalizedName = "MODERATOR",
                ConcurrencyStamp = "bc16f20d-e7b6-483f-a4da-25909c39ff44",
            });

            entity.HasData(new Role
            {
                Id = Guid.Parse("3d15ca3a-584e-4d30-94df-b43d2303a4f4"),
                Name = "Administrator",
                NormalizedName = "ADMINISTRATOR",
                ConcurrencyStamp = "b770c2f0-f26f-4519-81ba-76965982ae17",
            });
        });

        builder.Entity<IdentityUserLogin<Guid>>(entity =>
        {
            entity.Property(e => e.ProviderDisplayName).IsRequired();
        });
    }

    private static void CustomizeOpenIddict(ModelBuilder builder)
    {
        builder.UseOpenIddict<Guid>();

        builder.Entity<OpenIddictEntityFrameworkCoreApplication<Guid>>().ToTable("OpenIddictApplications", IdentitySchema);
        builder.Entity<OpenIddictEntityFrameworkCoreAuthorization<Guid>>().ToTable("OpenIddictAuthorizations", IdentitySchema);
        builder.Entity<OpenIddictEntityFrameworkCoreScope<Guid>>().ToTable("OpenIddictScopes", IdentitySchema);
        builder.Entity<OpenIddictEntityFrameworkCoreToken<Guid>>().ToTable("OpenIddictTokens", IdentitySchema);
    }
}
