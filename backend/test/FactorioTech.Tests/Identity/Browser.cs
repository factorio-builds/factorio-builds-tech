using FluentAssertions;
using System.Net;
using System.Text.RegularExpressions;

namespace FactorioTech.Tests.Identity;

/// <summary>
///     Keeps cookies, follows redirects within the site and submits forms including their hidden fields.
/// </summary>
public class Browser
{
    private readonly HttpClient client;

    public Browser(HttpClient client) => this.client = client;

    public Uri Url { get; private set; } = new("https://identity.test");
    public string Html { get; private set; } = string.Empty;
    public HttpStatusCode Status { get; private set; }

    /// <summary>The path of the current page, without the query string.</summary>
    public string Path => Url.AbsolutePath;

    /// <summary>Follows redirects until a page is reached, or a redirect leaves the site.</summary>
    public async Task Open(string url) => await Follow(await client.GetAsync(new Uri(Url, url)));

    /// <summary>Submits the form of the current page that contains the text, usually the name of a button.</summary>
    public async Task Submit(string formContaining, Dictionary<string, string>? values = null)
    {
        var form = Regex.Matches(Html, "<form.*?</form>", RegexOptions.Singleline).Select(m => m.Value)
            .FirstOrDefault(f => f.Contains(formContaining));
        form.Should().NotBeNull("the page should have a form containing \"{0}\": {1}", formContaining, Html);

        var fields = Regex.Matches(form!, "<input[^>]*>").Select(m => m.Value)
            .Where(input => Attribute(input, "name") != null)
            .GroupBy(input => Attribute(input, "name")!)
            .ToDictionary(g => g.Key, g => Attribute(g.First(), "value") ?? string.Empty);
        foreach (var (name, value) in values ?? new Dictionary<string, string>())
        {
            fields[name] = value;
        }

        var button = Regex.Matches(form!, "<button.*?</button>", RegexOptions.Singleline).Select(m => m.Value)
            .FirstOrDefault(b => b.Contains(formContaining));
        if (button != null && Attribute(button, "name") is { } buttonName)
            fields[buttonName] = Attribute(button, "value")!;

        var action = (button != null ? Attribute(button, "formaction") : null)
            ?? Attribute(Regex.Match(form!, "<form[^>]*>").Value, "action");

        await Follow(await client.PostAsync(string.IsNullOrEmpty(action) ? Url : new Uri(Url, action),
            new FormUrlEncodedContent(fields)));
    }

    public async Task<HttpResponseMessage> Post(string url, Dictionary<string, string> form) =>
        await client.PostAsync(new Uri(Url, url), new FormUrlEncodedContent(form));

    public string? Field(string name) => Regex.Matches(Html, "<input[^>]*>").Select(m => m.Value)
        .Where(input => Attribute(input, "name") == name)
        .Select(input => Attribute(input, "value"))
        .FirstOrDefault();

    private async Task Follow(HttpResponseMessage response)
    {
        Url = response.RequestMessage!.RequestUri!;

        while (response.Headers.Location != null)
        {
            Url = new Uri(Url, response.Headers.Location);
            if (Url.Host != "identity.test")
            {
                Html = string.Empty;
                Status = response.StatusCode;
                return;
            }

            response = await client.GetAsync(Url);
        }

        Html = await response.Content.ReadAsStringAsync();
        Status = response.StatusCode;
    }

    private static string? Attribute(string element, string name)
    {
        var match = Regex.Match(element, $"\\s{name}=\"([^\"]*)\"");
        return match.Success ? WebUtility.HtmlDecode(match.Groups[1].Value) : null;
    }
}
