using FactorioTech.Core;
using FactorioTech.Identity.Configuration;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;

namespace FactorioTech.Identity.Extensions;

public static class OAuthClientRegistration
{
    private static readonly TimeSpan KeepExpiredTokens = TimeSpan.FromDays(14);

    /// <summary>
    ///     Copies the clients from the configuration to the database, which is where OpenIddict looks for them.
    /// </summary>
    public static IApplicationBuilder EnsureOAuthClientsAreRegistered(this IApplicationBuilder app)
    {
        using var scope = app.ApplicationServices.CreateScope();
        Run(scope.ServiceProvider).GetAwaiter().GetResult();

        return app;
    }

    private static async Task Run(IServiceProvider services)
    {
        var clients = IdentityConfig.GetClients(
            services.GetRequiredService<IWebHostEnvironment>(),
            services.GetRequiredService<IOptions<AppConfig>>().Value,
            services.GetRequiredService<IOptions<OAuthClientConfig>>().Value.OAuthClients);

        var applications = services.GetRequiredService<IOpenIddictApplicationManager>();
        foreach (var client in clients)
        {
            var existing = await applications.FindByClientIdAsync(client.ClientId!);
            if (existing == null)
            {
                await applications.CreateAsync(client);
            }
            else
            {
                await applications.UpdateAsync(existing, client);
            }
        }

        // Every login adds rows. Tokens go first, because an authorization is only removed once it has none left.
        var threshold = DateTimeOffset.UtcNow - KeepExpiredTokens;
        await services.GetRequiredService<IOpenIddictTokenManager>().PruneAsync(threshold);
        await services.GetRequiredService<IOpenIddictAuthorizationManager>().PruneAsync(threshold);
    }
}
