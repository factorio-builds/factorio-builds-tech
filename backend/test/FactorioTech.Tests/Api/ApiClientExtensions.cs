using FactorioTech.Tests.Helpers;
using FluentAssertions;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace FactorioTech.Tests.Api;

public static class ApiClientExtensions
{
    public static async Task<JsonElement> ReadJson(this HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<JsonElement>();

    /// <summary>
    ///     Asserts the status and includes the body in the message, which usually names the reason.
    /// </summary>
    public static async Task<JsonElement> ShouldReturn(this Task<HttpResponseMessage> request, HttpStatusCode status)
    {
        var response = await request;
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(status, "the response body is {0}", body);

        return response.Content.Headers.ContentType?.MediaType?.EndsWith("json") == true
            ? JsonSerializer.Deserialize<JsonElement>(body)
            : default;
    }

    public static async Task<string> CreatePayload(this HttpClient client, string encoded)
    {
        var body = await client.PutAsJsonAsync("/payloads", new { encoded }).ShouldReturn(HttpStatusCode.OK);
        return body.GetProperty("payload").GetProperty("hash").GetString()!;
    }

    public static async Task<string> CreatePayload(this HttpClient client) =>
        await client.CreatePayload(await UniqueBlueprint.Encode());

    /// <summary>
    ///     Publishes a build with an uploaded cover. Returns the created build.
    /// </summary>
    public static async Task<JsonElement> CreateBuild(this HttpClient client,
        string slug = "my-build", string title = "My build", string? encoded = null, params string[] tags)
    {
        var hash = await client.CreatePayload(encoded ?? await UniqueBlueprint.Encode());
        return await client.PostAsync("/builds", BuildForm(hash, slug, title, tags: tags))
            .ShouldReturn(HttpStatusCode.Created);
    }

    public static MultipartFormDataContent BuildForm(string hash,
        string? slug = "my-build", string title = "My build", byte[]? cover = null, string[]? tags = null)
    {
        var form = new MultipartFormDataContent
        {
            { new StringContent(hash), "hash" },
            { new StringContent(title), "title" },
            { new StringContent("A *description*"), "description" },
            { new StringContent("item"), "version.icons[0].type" },
            { new StringContent("spidertron"), "version.icons[0].name" },
        };

        if (slug != null)
            form.Add(new StringContent(slug), "slug");

        foreach (var tag in tags is { Length: > 0 } ? tags : new[] { "/belt/balancer" })
        {
            form.Add(new StringContent(tag), "tags");
        }

        return form.WithCoverFile(cover ?? TestImage.Png(1200, 600));
    }

    public static MultipartFormDataContent WithCoverFile(this MultipartFormDataContent form, byte[] image)
    {
        var file = new ByteArrayContent(image);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "cover.file", "cover.png");
        return form;
    }

    public static string Link(this JsonElement resource, string name) =>
        resource.GetProperty("_links").GetProperty(name).GetProperty("href").GetString()!;

    public static IEnumerable<string> LinkNames(this JsonElement resource) =>
        resource.GetProperty("_links").EnumerateObject().Select(link => link.Name);
}
