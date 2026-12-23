using AspNet.Security.OAuth.GitHub;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Configurations;
using DotNet.Testcontainers.Containers;
using Duende.IdentityServer.Configuration;
using FactorioTech.Core.Data;
using FactorioTech.Tests.Helpers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace FactorioTech.Tests.Identity;

[CollectionDefinition(Name)]
public class IdentityCollection : ICollectionFixture<IdentityFixture>
{
    public const string Name = "Identity";
}

/// <summary>
///     Runs the real identity server against a PostgreSQL container. GitHub is replaced: it logs in whoever
///     <see cref="GitHubUser" /> is. Outside of production, the server creates the users alice and bob.
/// </summary>
public class IdentityFixture : IAsyncLifetime
{
    private readonly string keyPath = Path.Combine(Path.GetTempPath(), $"identity-keys-{Guid.NewGuid()}");
    private readonly FakeHttpMessageHandler gitHub = new();

    private PostgreSqlTestcontainer postgres = null!;
    private WebApplicationFactory<FactorioTech.Identity.Program> factory = null!;

    public (int Id, string Login, string Name, string Email) GitHubUser { get; set; }
    public IServiceProvider Services => factory.Services;

    public async Task InitializeAsync()
    {
        postgres = new TestcontainersBuilder<PostgreSqlTestcontainer>()
            .WithDatabase(new PostgreSqlTestcontainerConfiguration("postgres:latest")
            {
                Database = "postgres",
                Username = "postgres",
                Password = "postgres",
            }).Build();

        await postgres.StartAsync();

        await using (var dbContext = AppDbContextFactory.CreateDbContext(postgres.ConnectionString))
        {
            await dbContext.Database.MigrateAsync();
        }

        gitHub.Respond = request => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = request.RequestUri!.AbsolutePath switch
            {
                "/login/oauth/access_token" => JsonContent.Create(new { access_token = "token", token_type = "bearer" }),
                "/user" => JsonContent.Create(new { id = GitHubUser.Id, login = GitHubUser.Login, name = GitHubUser.Name }),
                "/user/emails" => JsonContent.Create(new[] { new { email = GitHubUser.Email, primary = true, verified = true } }),
                _ => throw new InvalidOperationException($"Unexpected request to {request.RequestUri}"),
            },
        };

        factory = new WebApplicationFactory<FactorioTech.Identity.Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Test");
            builder.ConfigureAppConfiguration(config => config.AddInMemoryCollection(new Dictionary<string, string>
            {
                ["ConnectionStrings:Postgres"] = postgres.ConnectionString,
                ["OAuthProviders:GitHub:ClientId"] = "test",
                ["OAuthProviders:GitHub:ClientSecret"] = "test",
                ["OAuthProviders:Discord:ClientId"] = "test",
                ["OAuthProviders:Discord:ClientSecret"] = "test",
            }));
            builder.ConfigureTestServices(services =>
            {
                services.Configure<GitHubAuthenticationOptions>(GitHubAuthenticationDefaults.AuthenticationScheme,
                    options => options.BackchannelHttpHandler = gitHub);
                services.PostConfigure<IdentityServerOptions>(options => options.KeyManagement.KeyPath = keyPath);
            });
        });
    }

    public async Task DisposeAsync()
    {
        await factory.DisposeAsync();
        await postgres.DisposeAsync();
        if (Directory.Exists(keyPath))
            Directory.Delete(keyPath, true);
    }

    public Browser OpenBrowser() => new(factory.CreateClient(new WebApplicationFactoryClientOptions
    {
        AllowAutoRedirect = false,
        BaseAddress = new Uri("https://identity.test"),
    }));
}
