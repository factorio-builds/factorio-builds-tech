using FactorioTech.Core;
using FactorioTech.Core.Data;
using FactorioTech.Core.Domain;
using FactorioTech.Identity.Configuration;
using FactorioTech.Identity.Extensions;
using Microsoft.ApplicationInsights.Extensibility;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Logging;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace FactorioTech.Identity;

public class Startup
{
    private readonly IConfiguration configuration;
    private readonly IWebHostEnvironment environment;

    public Startup(IConfiguration configuration, IWebHostEnvironment environment)
    {
        this.configuration = configuration;
        this.environment = environment;
    }

    public void ConfigureServices(IServiceCollection services)
    {
        var appConfig = configuration.GetSection(nameof(AppConfig)).Get<AppConfig>() ?? new AppConfig();
        services.AddSingleton(Options.Create(appConfig));

        services.AddRazorPages();
        services.Configure<RouteOptions>(options =>
        {
            options.LowercaseUrls = true;
        });

        services.AddDatabaseDeveloperPageExceptionFilter();
        services.AddDbContext<AppDbContext>(options =>
        {
            options.UseNpgsql(DatabaseConnection.WithPoolLimit(configuration.GetConnectionString("Postgres")),
                o => o.UseNodaTime());

            if (environment.IsDevelopment())
            {
                options.EnableDetailedErrors();
                options.EnableSensitiveDataLogging();
                options.ConfigureWarnings(w => w.Log(
                    CoreEventId.FirstWithoutOrderByAndFilterWarning,
                    CoreEventId.RowLimitingOperationWithoutOrderByWarning,
                    CoreEventId.DistinctAfterOrderByWithoutRowLimitingOperatorWarning));
            }
        });

        services.AddIdentity<User, Role>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddDefaultTokenProviders();

        services.Configure<IdentityOptions>(options =>
        {
            options.User.RequireUniqueEmail = true;
            options.User.AllowedUserNameCharacters = AppConfig.Policies.Slug.AllowedCharacters;
            options.ClaimsIdentity.UserIdClaimType = Claims.Subject;
            options.ClaimsIdentity.UserNameClaimType = Claims.Name;
            options.ClaimsIdentity.RoleClaimType = Claims.Role;
        });

        services.AddTransient<IUserValidator<User>, CustomUserNamePolicy>();

        services.Configure<OAuthClientConfig>(configuration);

        var keysDir = Path.Join(appConfig.ProtectedDataDir, "keys");
        services.AddOpenIddict()
            .AddCore(options => options.UseEntityFrameworkCore()
                .UseDbContext<AppDbContext>()
                .ReplaceDefaultEntities<Guid>())
            .AddServer(options =>
            {
                options.SetAuthorizationEndpointUris(OpenIdEndpoints.AuthorizePath)
                    .SetTokenEndpointUris(OpenIdEndpoints.TokenPath)
                    .SetEndSessionEndpointUris(OpenIdEndpoints.EndSessionPath);

                options.AllowAuthorizationCodeFlow()
                    .RequireProofKeyForCodeExchange();

                options.RegisterScopes(Scopes.Email, Scopes.Profile);

                options.AddSigningKey(ServerKeys.LoadOrCreate(keysDir, "signing"))
                    .AddEncryptionKey(ServerKeys.LoadOrCreate(keysDir, "encryption"));

                // the API only checks the signature
                options.DisableAccessTokenEncryption();

                options.UseAspNetCore()
                    .EnableAuthorizationEndpointPassthrough()
                    .EnableEndSessionEndpointPassthrough()
                    .EnableErrorPassthrough();
            });

        services.ConfigureApplicationCookie(options =>
        {
            options.LoginPath = "/login";
            options.LogoutPath = "/logout";
            options.AccessDeniedPath = "/errors/403";
            options.ReturnUrlParameter = "returnurl";
        });

        var authenticationBuilder = services.AddAuthentication();
        var oAuthProviderConfig = configuration.Get<OAuthProviderConfig>();
        if (oAuthProviderConfig?.OAuthProviders?.Any() == true)
        {
            if (oAuthProviderConfig!.OAuthProviders!.TryGetValue("GitHub", out var gitHubCredentials))
            {
                authenticationBuilder.AddGitHub(options =>
                {
                    options.ClientId = gitHubCredentials.ClientId;
                    options.ClientSecret = gitHubCredentials.ClientSecret;
                    options.Scope.Add("user:email");
                });
            }

            if (oAuthProviderConfig!.OAuthProviders!.TryGetValue("Discord", out var discordCredentials))
            {
                authenticationBuilder.AddDiscord(options =>
                {
                    options.ClientId = discordCredentials.ClientId;
                    options.ClientSecret = discordCredentials.ClientSecret;
                    options.Scope.Add("email");
                });
            }
        }

        services.AddCors(options =>
        {
            options.AddDefaultPolicy(builder =>
                builder.AllowAnyHeader()
                    .AllowAnyMethod()
                    .AllowCredentials()
                    .Let(b => environment.IsProduction()
                        ? b.WithOrigins($"{appConfig.ApiUri.Scheme}://{appConfig.ApiUri.Authority}")
                        : b.WithOrigins($"{appConfig.ApiUri.Scheme}://{appConfig.ApiUri.Authority}",
                            "https://api.local.factorio.tech", "https://localhost:5101")));
        });

        services.AddApplicationInsightsTelemetry(options =>
        {
            options.ApplicationVersion = BuildInformation.Version;
        });

        services.AddSingleton<ITelemetryInitializer, CloudRoleInitializer>();
        services.AddSingleton<ITelemetryInitializer, UserInitializer>();

        if (!environment.IsProduction())
        {
            services.AddTransient<DevDataSeeder>();
        }

        if (!environment.IsDevelopment())
        {
            // todo
            // services.AddDataProtection()
            //     .PersistKeysToFileSystem(new DirectoryInfo(Path.Join(appConfig.ProtectedDataDir, "dataprotection")))
            //     .ProtectKeysWithCertificate(new X509Certificate2("/mnt/keys/certificate.pfx"));
        }

        services.AddTransient<DevDataSeeder>();
    }

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
        // The app is only reachable through a reverse proxy, whose address isn't known in advance.
        // Headers from proxies that aren't listed are ignored, unless both lists are empty.
        var forwardedHeaders = new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedProto,
        };
        forwardedHeaders.KnownIPNetworks.Clear();
        forwardedHeaders.KnownProxies.Clear();
        app.UseForwardedHeaders(forwardedHeaders);

        if (!env.IsProduction())
        {
            IdentityModelEventSource.ShowPII = true;
            app.UseDeveloperExceptionPage();
        }

        if (!env.IsDevelopment())
        {
            app.UseHsts();
        }

        app.UseHttpsRedirection();
        app.UseStaticFiles();
        app.UseRouting();
        app.UseCors();
        app.UseAuthentication();
        app.UseAuthorization();

        app.UseEndpoints(endpoints =>
        {
            endpoints.MapRazorPages();
            endpoints.MapOpenIdEndpoints();
        });

        if (!environment.IsProduction())
        {
            app.EnsureDevelopmentDataIsSeeded();
        }

        app.EnsureOAuthClientsAreRegistered();
    }
}
