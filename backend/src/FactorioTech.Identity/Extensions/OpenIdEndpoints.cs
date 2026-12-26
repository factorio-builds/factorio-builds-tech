using FactorioTech.Core.Domain;
using FactorioTech.Identity.Configuration;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using System.Collections.Immutable;
using System.Security.Claims;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace FactorioTech.Identity.Extensions;

/// <summary>
///     The parts of OpenID Connect that depend on our users. OpenIddict validates each request before it gets here,
///     and turns the result into a response. It handles the token endpoint on its own, with the claims from here.
/// </summary>
public static class OpenIdEndpoints
{
    public const string AuthorizePath = "/connect/authorize";
    public const string TokenPath = "/connect/token";
    public const string EndSessionPath = "/connect/endsession";

    private const string ServerScheme = OpenIddictServerAspNetCoreDefaults.AuthenticationScheme;

    public static void MapOpenIdEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet(AuthorizePath, Authorize);
        endpoints.MapGet(EndSessionPath, EndSession);
    }

    private static async Task<IResult> Authorize(
        HttpContext context, UserManager<User> userManager, SignInManager<User> signInManager, ILogger<Startup> logger)
    {
        if (IsInvalid(context, logger))
            return Results.Redirect("/errors/500");

        var request = context.GetOpenIddictServerRequest()!;
        var login = await context.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        var user = login.Succeeded ? await userManager.GetUserAsync(login.Principal) : null;

        if (user == null)
        {
            // the user was deleted: the login page would send them straight back here
            if (login.Succeeded)
                await signInManager.SignOutAsync();

            return request.HasPromptValue(PromptValues.None)
                ? Results.Forbid(
                    new AuthenticationProperties(new Dictionary<string, string?>
                    {
                        [OpenIddictServerAspNetCoreConstants.Properties.Error] = Errors.LoginRequired,
                    }),
                    new[] { ServerScheme })
                : Results.Challenge(
                    new AuthenticationProperties { RedirectUri = context.Request.Path + context.Request.QueryString },
                    new[] { IdentityConstants.ApplicationScheme });
        }

        var identity = new ClaimsIdentity(TokenValidationParameters.DefaultAuthenticationType, Claims.Name, Claims.Role);
        identity.SetScopes(request.GetScopes());
        identity.SetClaim(Claims.Subject, user.Id.ToString());

        if (identity.HasScope(Scopes.Email))
        {
            identity.SetClaim(Claims.Email, user.Email);
        }

        if (identity.HasScope(Scopes.Profile))
        {
            identity
                .SetClaim(IdentityConfig.ClaimTypes.UserName, user.UserName)
                .SetClaim(IdentityConfig.ClaimTypes.RegisteredAt, user.RegisteredAt.ToDateTimeUtc().ToString("O"))
                .SetClaim(Claims.Name, user.DisplayName)
                .SetClaim(Claims.Zoneinfo, user.TimeZone?.Id)
                .SetClaims(Claims.Role, (await userManager.GetRolesAsync(user)).ToImmutableArray());
        }

        // The website keeps the access token in a cookie, which browsers drop above 4 KB. It only has what the API needs.
        identity.SetDestinations(claim => claim.Type is Claims.Subject or Claims.Role or IdentityConfig.ClaimTypes.UserName
            ? new[] { Destinations.AccessToken, Destinations.IdentityToken }
            : new[] { Destinations.IdentityToken });

        return Results.SignIn(new ClaimsPrincipal(identity), authenticationScheme: ServerScheme);
    }

    private static async Task<IResult> EndSession(
        HttpContext context, SignInManager<User> signInManager, ILogger<Startup> logger)
    {
        if (IsInvalid(context, logger))
            return Results.Redirect("/errors/500");

        await signInManager.SignOutAsync();
        logger.LogInformation("User logged out");

        // the redirect uri is only used when the request has none
        return Results.SignOut(new AuthenticationProperties { RedirectUri = "/logout" }, new[] { ServerScheme });
    }

    private static bool IsInvalid(HttpContext context, ILogger logger)
    {
        var response = context.GetOpenIddictServerResponse();
        if (response == null)
            return false;

        logger.LogWarning("Rejected {Path}: {Error} {Description}",
            context.Request.Path, response.Error, response.ErrorDescription);
        return true;
    }
}
