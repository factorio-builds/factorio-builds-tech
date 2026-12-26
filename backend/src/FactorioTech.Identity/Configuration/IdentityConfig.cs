using FactorioTech.Core;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace FactorioTech.Identity.Configuration;

public static class IdentityConfig
{
    public static class ClaimTypes
    {
        public const string UserName = "username";
        public const string RegisteredAt = "registered_at";
    }

    public static IEnumerable<OpenIddictApplicationDescriptor> GetClients(
        IWebHostEnvironment environment, AppConfig appConfig,
        OAuthClientConfig.AvailableOAuthClients clientConfig)
    {
        var web = CreateClient(clientConfig.Web.ClientId, clientConfig.Web.ClientSecret);
        web.RedirectUris.Add(new Uri(clientConfig.Web.RedirectUri));
        web.PostLogoutRedirectUris.Add(new Uri(clientConfig.Web.PostLogoutRedirectUri));

        if (environment.IsProduction())
            return new[] { web };

        web.RedirectUris.Add(new Uri("http://localhost:3000/api/auth/callback"));
        web.RedirectUris.Add(new Uri("https://local.factorio.tech/api/auth/callback"));
        web.PostLogoutRedirectUris.Add(new Uri("http://localhost:3000"));

        var swagger = CreateClient("swagger", "swagger");
        swagger.RedirectUris.Add(new Uri(appConfig.ApiUri, "swagger/oauth2-redirect.html"));

        return new[] { web, swagger };
    }

    private static OpenIddictApplicationDescriptor CreateClient(string clientId, string clientSecret) => new()
    {
        ClientId = clientId,
        ClientSecret = clientSecret,
        ClientType = ClientTypes.Confidential,
        ConsentType = ConsentTypes.Implicit,
        Permissions =
        {
            Permissions.Endpoints.Authorization,
            Permissions.Endpoints.Token,
            Permissions.Endpoints.EndSession,
            Permissions.GrantTypes.AuthorizationCode,
            Permissions.ResponseTypes.Code,
            Permissions.Scopes.Email,
            Permissions.Scopes.Profile,
        },
    };
}
