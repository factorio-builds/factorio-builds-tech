using Azure.Storage.Blobs;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Configurations;
using DotNet.Testcontainers.Containers;
using FactorioTech.Core.Data;
using FactorioTech.Core.Domain;
using FactorioTech.Tests.Helpers;
using IdentityModel;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Claims;
using System.Security.Cryptography;
using Xunit;

namespace FactorioTech.Tests.Api;

[CollectionDefinition(Name)]
public class ApiCollection : ICollectionFixture<ApiFixture>
{
    public const string Name = "Api";
}

/// <summary>
///     Runs the real API against PostgreSQL and Azurite containers. Only the renderer and the signing keys
///     of the identity server are replaced. The database is shared, so tests create their own users and
///     must not depend on the total number of builds.
/// </summary>
public class ApiFixture : IAsyncLifetime
{
    private const string Issuer = "https://identity.test";
    private const string AzuriteKey =
        "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==";

    private readonly RsaSecurityKey signingKey = new(RSA.Create(2048));

    private PostgreSqlTestcontainer postgres = null!;
    private TestcontainersContainer azurite = null!;
    private WebApplicationFactory<FactorioTech.Api.Program> factory = null!;

    public FakeHttpMessageHandler Renderer { get; } = new();
    public IServiceProvider Services => factory.Services;
    public BlobServiceClient Blobs => Services.GetRequiredService<BlobServiceClient>();

    public async Task InitializeAsync()
    {
        postgres = new TestcontainersBuilder<PostgreSqlTestcontainer>()
            .WithDatabase(new PostgreSqlTestcontainerConfiguration("postgres:latest")
            {
                Database = "postgres",
                Username = "postgres",
                Password = "postgres",
            }).Build();

        azurite = new TestcontainersBuilder<TestcontainersContainer>()
            .WithImage("mcr.microsoft.com/azure-storage/azurite")
            .WithCommand("azurite-blob", "--blobHost", "0.0.0.0", "--skipApiVersionCheck")
            .WithPortBinding(10000, true)
            // the image has no bash, which UntilPortIsAvailable needs
            .WithWaitStrategy(Wait.ForUnixContainer().UntilCommandIsCompleted("nc -z 127.0.0.1 10000"))
            .Build();

        await Task.WhenAll(postgres.StartAsync(), azurite.StartAsync());

        await using (var dbContext = CreateDbContext())
        {
            await dbContext.Database.MigrateAsync();
        }

        // the Azure SDK reads the account name from the first part of a host name, but from the path for an IP address
        var azuriteAddress = (await Dns.GetHostAddressesAsync(azurite.Hostname))
            .First(a => a.AddressFamily == AddressFamily.InterNetwork);

        factory = new WebApplicationFactory<FactorioTech.Api.Program>().WithWebHostBuilder(builder =>
        {
            // any other environment downloads and imports the development data on startup
            builder.UseEnvironment("Production");
            builder.ConfigureAppConfiguration(config => config.AddInMemoryCollection(new Dictionary<string, string>
            {
                ["ConnectionStrings:Postgres"] = postgres.ConnectionString,
                ["ConnectionStrings:Storage"] =
                    $"DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey={AzuriteKey};"
                    + $"BlobEndpoint=http://{azuriteAddress}:{azurite.GetMappedPublicPort(10000)}/devstoreaccount1;",
                ["AppConfig:IdentityUri"] = Issuer,
            }));
            builder.ConfigureTestServices(services =>
            {
                services.AddHttpClient(Options.DefaultName).ConfigurePrimaryHttpMessageHandler(() => Renderer);
                services.Configure<JwtBearerOptions>("Bearer", options =>
                {
                    options.Configuration = new OpenIdConnectConfiguration { Issuer = Issuer };
                    options.Configuration.SigningKeys.Add(signingKey);
                });
            });
        });
    }

    public async Task DisposeAsync()
    {
        await factory.DisposeAsync();
        await Task.WhenAll(postgres.DisposeAsync().AsTask(), azurite.DisposeAsync().AsTask());
    }

    public AppDbContext CreateDbContext() => AppDbContextFactory.CreateDbContext(postgres.ConnectionString);

    public HttpClient CreateClient() => factory.CreateClient(new WebApplicationFactoryClientOptions
    {
        AllowAutoRedirect = false,
        BaseAddress = new Uri("https://api.test"),
    });

    /// <summary>
    ///     Creates a user in the database and a client that sends an access token for that user.
    /// </summary>
    public async Task<(HttpClient Client, User User)> CreateUser(params string[] roles)
    {
        await using var dbContext = CreateDbContext();
        var user = await new UserBuilder().Save(dbContext);

        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", CreateToken(user, roles));

        return (client, user);
    }

    public void RendererReturns(byte[] image) => Renderer.Respond = _ => new HttpResponseMessage(HttpStatusCode.OK)
    {
        Content = new ByteArrayContent(image),
    };

    private string CreateToken(User user, IEnumerable<string> roles)
    {
        var claims = new List<Claim>
        {
            new(JwtClaimTypes.Subject, user.Id.ToString()),
            new("username", user.UserName),
        };
        claims.AddRange(roles.Select(role => new Claim(JwtClaimTypes.Role, role)));

        return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            Issuer, null, claims,
            notBefore: DateTime.UtcNow.AddMinutes(-1),
            expires: DateTime.UtcNow.AddMinutes(10),
            signingCredentials: new SigningCredentials(signingKey, SecurityAlgorithms.RsaSha256)));
    }
}
