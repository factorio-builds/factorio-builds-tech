using FactorioTech.Core.Domain;
using FactorioTech.Identity;
using FactorioTech.Identity.Configuration;
using FactorioTech.Tests.Helpers;
using FluentAssertions;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using Xunit;

namespace FactorioTech.Tests.Identity;

[Collection(IdentityCollection.Name)]
[Trait("Type", "Slow")]
public class LoginTests
{
    private static readonly OAuthClientConfig.OAuthClientSettings Website = new OAuthClientConfig().OAuthClients.Web;

    private readonly IdentityFixture identity;

    public LoginTests(IdentityFixture identity) => this.identity = identity;

    [Fact]
    public async Task LocalLogin_ShouldOpenTheAccountPage()
    {
        var browser = await LogIn("alice");

        browser.Path.Should().Be("/manage");
        browser.Field("Input.UserName").Should().Be("alice");
        browser.Field("Input.Email").Should().Be("AliceSmith@email.com");

        await browser.Open("/login");
        browser.Path.Should().Be("/manage", "the user is already logged in");
    }

    [Fact]
    public async Task LoginPage_ShouldShowTheIconsWithoutScriptsOrFonts()
    {
        var browser = identity.OpenBrowser();
        await browser.Open("/login");

        browser.Html.Should().MatchRegex("value=\"GitHub\"[^>]*>\\s*<svg class=\"icon\"");
        browser.Html.Should().NotContain("<script src").And.NotContain("font-awesome");
    }

    [Theory]
    [InlineData("alice", "wrong")]
    [InlineData("nobody", "Pass123$")]
    [InlineData("alice", "")]
    public async Task LocalLogin_ShouldRejectWrongCredentials(string username, string password)
    {
        var browser = await LogIn(username, password);

        browser.Path.Should().Be("/login");
        browser.Html.Should().Contain("Invalid login attempt.");
        await browser.Open("/manage");
        browser.Path.Should().Be("/login");
    }

    [Fact]
    public async Task LocalLogin_ShouldReturnToThePageThatNeededIt()
    {
        var browser = identity.OpenBrowser();
        await browser.Open("/manage/email");
        browser.Path.Should().Be("/login");

        await browser.Submit("Input.Username", Credentials("bob", DevDataSeeder.Password));

        browser.Path.Should().Be("/manage/email");
    }

    [Fact]
    public async Task Logout_ShouldEndTheSession()
    {
        var browser = await LogIn("alice");

        await browser.Open("/logout");
        browser.Html.Should().Contain("You have successfully logged out");

        await browser.Open("/manage");
        browser.Path.Should().Be("/login");
    }

    /// <summary>
    ///     The same requests that the website makes when someone logs in and out.
    /// </summary>
    [Fact]
    public async Task WebsiteLogin_ShouldIssueTokensAndEndTheSession()
    {
        var browser = identity.OpenBrowser();
        var verifier = CreateVerifier();
        await browser.Open(AuthorizeUrl("openid profile email", verifier));
        browser.Path.Should().Be("/login");

        await browser.Submit("Input.Username", Credentials("alice", DevDataSeeder.Password));

        browser.Url.ToString().Should().StartWith(Website.RedirectUri);
        var callback = QueryHelpers.ParseQuery(browser.Url.Query);
        callback["state"].ToString().Should().Be("the-state");

        var tokens = await RequestTokens(browser, verifier).ShouldReturn(HttpStatusCode.OK);

        var idToken = tokens.GetProperty("id_token").GetString()!;
        foreach (var token in new[] { idToken, tokens.GetProperty("access_token").GetString()! })
        {
            var claims = new JwtSecurityTokenHandler().ReadJwtToken(token).Claims.ToLookup(c => c.Type, c => c.Value);
            claims["username"].Should().Equal("alice");
            claims["role"].Should().Equal(Role.Administrator);
        }

        await browser.Open("https://identity.test/connect/endsession"
            + $"?client_id={Website.ClientId}&post_logout_redirect_uri={Uri.EscapeDataString(Website.PostLogoutRedirectUri)}");
        browser.Url.Should().Be(new Uri(Website.PostLogoutRedirectUri));
        await browser.Open("https://identity.test/manage");
        browser.Path.Should().Be("/login");
    }

    [Fact]
    public async Task WebsiteLogin_ShouldKeepTheAccessTokenSmall()
    {
        // the longest name that is allowed, which JSON escapes to 6 bytes per letter
        var displayName = new string('Ж', 100);
        identity.GitHubUser = (Random.Shared.Next(), "cyrillic", displayName, "cyrillic@example.com");
        var browser = await LogInWithGitHub();
        await browser.Submit("Register");
        var verifier = CreateVerifier();

        await browser.Open(AuthorizeUrl("openid profile email", verifier));
        var tokens = await RequestTokens(browser, verifier).ShouldReturn(HttpStatusCode.OK);

        var idToken = new JwtSecurityTokenHandler().ReadJwtToken(tokens.GetProperty("id_token").GetString());
        idToken.Claims.Should().Contain(c => c.Type == "name" && c.Value == displayName);
        tokens.GetProperty("access_token").GetString()!.Length.Should().BeLessThan(1500);
    }

    [Fact]
    public async Task WebsiteLogin_ShouldAskDeletedUsersToLogInAgain()
    {
        var browser = await Register("deleted");
        using (var scope = identity.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            (await users.DeleteAsync(await users.FindByNameAsync("deleted"))).Succeeded.Should().BeTrue();
        }

        await browser.Open(AuthorizeUrl("openid", CreateVerifier()));

        browser.Path.Should().Be("/login");
        browser.Html.Should().Contain("Input.Username");
    }

    [Fact]
    public async Task WebsiteLogin_ShouldRejectAWrongVerifier()
    {
        var browser = await LogIn("alice");
        await browser.Open(AuthorizeUrl("openid", CreateVerifier()));

        await RequestTokens(browser, CreateVerifier()).ShouldReturn(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task WebsiteLogin_ShouldNotAskToLogIn_WhenPromptIsNone()
    {
        var browser = identity.OpenBrowser();

        await browser.Open(AuthorizeUrl("openid", CreateVerifier()) + "&prompt=none");

        browser.Url.ToString().Should().StartWith(Website.RedirectUri).And.Contain("error=login_required");
    }

    [Fact]
    public async Task WebsiteLogout_ShouldShowTheLogoutPage_WhenThereIsNoRedirectUri()
    {
        var browser = await LogIn("alice");

        await browser.Open("/connect/endsession");

        browser.Path.Should().Be("/logout");
        await browser.Open("/manage");
        browser.Path.Should().Be("/login");
    }

    [Fact]
    public async Task WebsiteLogout_ShouldRejectOtherRedirectUris()
    {
        var browser = await LogIn("alice");

        await browser.Open("/connect/endsession?post_logout_redirect_uri=https%3A%2F%2Fevil.example");

        browser.Path.Should().Be("/errors/500");
    }

    [Fact]
    public async Task WebsiteLogin_ShouldRejectOtherRedirectUris()
    {
        var browser = identity.OpenBrowser();

        await browser.Open(AuthorizeUrl("openid", CreateVerifier())
            .Replace(new Uri(Website.RedirectUri).Host, "evil.example"));

        browser.Path.Should().Be("/errors/500");
    }

    [Fact]
    public async Task GitHubLogin_ShouldRegisterOnceAndThenLogIn()
    {
        identity.GitHubUser = (1001, "octocat", "The Octocat", "octocat@example.com");
        var browser = await LogInWithGitHub();

        browser.Path.Should().Be("/externallogin");
        browser.Field("Input.UserName").Should().Be("octocat");
        browser.Field("Input.DisplayName").Should().Be("The Octocat");
        browser.Field("Input.Email").Should().Be("octocat@example.com");
        await browser.Submit("Register");
        browser.Path.Should().Be("/manage");
        browser.Field("Input.UserName").Should().Be("octocat");

        browser = await LogInWithGitHub();
        browser.Path.Should().Be("/manage", "the account exists now");
    }

    [Theory]
    [InlineData("alice", "is already taken")]
    [InlineData("admin", "must not match any of the blocked terms")]
    [InlineData("no spaces", "must match the regular expression")]
    [InlineData("ab", "minimum length of 3")]
    public async Task GitHubLogin_ShouldAskForAnotherUsername(string username, string message)
    {
        identity.GitHubUser = (Random.Shared.Next(), "someone", "Someone", $"{Guid.NewGuid()}@example.com");
        var browser = await LogInWithGitHub();

        await browser.Submit("Register", new Dictionary<string, string> { ["Input.UserName"] = username });

        browser.Path.Should().Be("/externallogin");
        browser.Html.Should().Contain(message);
    }

    [Fact]
    public async Task GitHubLogin_ShouldReturnToTheLoginPage_WhenItIsCancelled()
    {
        var browser = identity.OpenBrowser();

        await browser.Open("/externallogin?handler=Callback&remoteError=access_denied");
        browser.Path.Should().Be("/login");

        await browser.Open("/externallogin?handler=Callback");
        browser.Path.Should().Be("/login");
    }

    [Fact]
    public async Task UserManager_ShouldStillAcceptValidNames_AfterRejectingOne()
    {
        foreach (var invalid in new[] { "admin", "ab", "with space" })
        {
            (await CreateUser(invalid)).Succeeded.Should().BeFalse(invalid);
        }

        (await CreateUser("valid-name")).Succeeded.Should().BeTrue();
    }

    [Fact]
    public async Task UserManager_ShouldAcceptPartsOfBlockedNames()
    {
        // "administrator" is blocked
        (await CreateUser("minis")).Succeeded.Should().BeTrue();
    }

    [Fact]
    public async Task ManageProfile_ShouldChangeTheDisplayName()
    {
        var browser = await Register("renamer");

        await browser.Submit("Save", new Dictionary<string, string> { ["Input.DisplayName"] = "New name" });

        browser.Html.Should().Contain("Your profile has been updated");
        browser.Field("Input.DisplayName").Should().Be("New name");

        await browser.Submit("Save", new Dictionary<string, string> { ["Input.DisplayName"] = "ab" });
        browser.Html.Should().Contain("minimum length of 3");
    }

    [Fact]
    public async Task ManageEmail_ShouldConfirmTheRequest()
    {
        var browser = await Register("mailer");
        await browser.Open("/manage/email");

        await browser.Submit("Change email", new Dictionary<string, string> { ["Input.NewEmail"] = "new@example.com" });
        browser.Html.Should().Contain("Confirmation link to change email sent");

        await browser.Submit("Change email");
        browser.Html.Should().Contain("Your email is unchanged");

        await browser.Submit("Change email", new Dictionary<string, string> { ["Input.NewEmail"] = "invalid" });
        browser.Html.Should().Contain("not a valid e-mail address");
    }

    [Fact]
    public async Task ConfirmEmail_ShouldAcceptTheTokenOfTheUser()
    {
        var browser = await Register("confirmer");
        string id, code, changeCode;
        using (var scope = identity.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            var user = await users.FindByNameAsync("confirmer");
            id = user.Id.ToString();
            code = Encode(await users.GenerateEmailConfirmationTokenAsync(user));
            changeCode = Encode(await users.GenerateChangeEmailTokenAsync(user, "changed@example.com"));
        }

        await browser.Open($"/confirmemail?userId={id}&code={Encode("wrong")}");
        browser.Html.Should().Contain("Error confirming your email");
        await browser.Open($"/confirmemail?userId={id}&code={code}");
        browser.Html.Should().Contain("Thank you for confirming your email");

        // tokens of the first confirmation stay valid, because it doesn't change the security stamp
        await browser.Open($"/confirmemailchange?userId={id}&email=other@example.com&code={changeCode}");
        browser.Html.Should().Contain("Error changing email");
        await browser.Open($"/confirmemailchange?userId={id}&email=changed@example.com&code={changeCode}");
        browser.Html.Should().Contain("Thank you for confirming your email change");
        browser.Field("Input.NewEmail").Should().Be("changed@example.com");

        await browser.Open($"/confirmemail?userId={Guid.NewGuid()}&code={code}");
        browser.Status.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task ManageExternalLogins_ShouldLinkAndRemoveGitHub()
    {
        var browser = await LogIn("bob");
        identity.GitHubUser = (2002, "bob-on-github", "Bob", "bob@example.com");
        await browser.Open("/manage/externallogins");

        await browser.Submit("GitHub");
        await ReturnFromGitHub(browser);
        browser.Html.Should().Contain("The external login was added");

        await browser.Submit("Remove");
        browser.Html.Should().Contain("The external login was removed");
    }

    [Theory]
    [InlineData("/errors/403")]
    [InlineData("/errors/404")]
    [InlineData("/errors/500")]
    public async Task ErrorPages_ShouldRender(string url)
    {
        var browser = identity.OpenBrowser();

        await browser.Open(url);

        browser.Status.Should().Be(HttpStatusCode.OK);
        browser.Html.Should().Contain("<h1");
    }

    private async Task<IdentityResult> CreateUser(string username)
    {
        using var scope = identity.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        return await users.CreateAsync(new User { UserName = username, Email = $"{Guid.NewGuid()}@example.com" });
    }

    private async Task<Browser> LogIn(string username, string? password = null)
    {
        var browser = identity.OpenBrowser();
        await browser.Open("/login");
        await browser.Submit("Input.Username", Credentials(username, password ?? DevDataSeeder.Password));
        return browser;
    }

    private async Task<Browser> LogInWithGitHub()
    {
        var browser = identity.OpenBrowser();
        await browser.Open("/login");
        await browser.Submit("GitHub");
        await ReturnFromGitHub(browser);
        return browser;
    }

    private static async Task ReturnFromGitHub(Browser browser)
    {
        browser.Url.Host.Should().Be("github.com");
        var state = QueryHelpers.ParseQuery(browser.Url.Query)["state"].ToString();
        await browser.Open($"https://identity.test/signin-github?code=code&state={Uri.EscapeDataString(state)}");
    }

    private async Task<Browser> Register(string username)
    {
        identity.GitHubUser = (Random.Shared.Next(), username, username, $"{username}@example.com");
        var browser = await LogInWithGitHub();
        await browser.Submit("Register");
        browser.Path.Should().Be("/manage");
        return browser;
    }

    private static Dictionary<string, string> Credentials(string username, string password) => new()
    {
        ["Input.Username"] = username,
        ["Input.Password"] = password,
    };

    private static string Encode(string token) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));

    private static string CreateVerifier() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    private Task<HttpResponseMessage> RequestTokens(Browser browser, string verifier) =>
        identity.OpenBrowser().Post("https://identity.test/connect/token", new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["code"] = QueryHelpers.ParseQuery(browser.Url.Query)["code"].ToString(),
            ["redirect_uri"] = Website.RedirectUri,
            ["code_verifier"] = verifier,
            ["client_id"] = Website.ClientId,
            ["client_secret"] = Website.ClientSecret,
        });

    private static string AuthorizeUrl(string scope, string verifier) =>
        QueryHelpers.AddQueryString("https://identity.test/connect/authorize", new Dictionary<string, string?>
        {
            ["client_id"] = Website.ClientId,
            ["redirect_uri"] = Website.RedirectUri,
            ["response_type"] = "code",
            ["scope"] = scope,
            ["state"] = "the-state",
            ["code_challenge"] = WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))),
            ["code_challenge_method"] = "S256",
        });
}
