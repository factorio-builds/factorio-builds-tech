using FluentAssertions;
using System.Net;
using System.Text.Json;

namespace FactorioTech.Tests.Helpers;

public static class HttpResponseExtensions
{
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
}
