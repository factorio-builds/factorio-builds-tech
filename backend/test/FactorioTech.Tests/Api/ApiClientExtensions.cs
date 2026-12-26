using FactorioTech.Tests.Helpers;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace FactorioTech.Tests.Api;

public static class ApiClientExtensions
{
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
        string? slug = "my-build", string title = "My build", byte[]? cover = null, string[]? tags = null) =>
        BuildFormWithoutCover(hash, slug, title, tags).WithCoverFile(cover ?? TestImage.Png(1200, 600));

    public static MultipartFormDataContent BuildFormWithoutCover(string hash,
        string? slug = "my-build", string title = "My build", string[]? tags = null, string description = "A *description*")
    {
        var form = new MultipartFormDataContent
        {
            { new StringContent(hash), "hash" },
            { new StringContent(title), "title" },
            { new StringContent(description), "description" },
            { new StringContent("item"), "version.icons[0].type" },
            { new StringContent("spidertron"), "version.icons[0].name" },
        };

        if (slug != null)
            form.Add(new StringContent(slug), "slug");

        foreach (var tag in tags is { Length: > 0 } ? tags : new[] { "/belt/balancer" })
        {
            form.Add(new StringContent(tag), "tags");
        }

        return form;
    }

    public static MultipartFormDataContent With(this MultipartFormDataContent form, string name, string value)
    {
        form.Add(new StringContent(value), name);
        return form;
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
