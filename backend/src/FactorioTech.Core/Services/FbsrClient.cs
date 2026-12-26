using Microsoft.Extensions.Logging;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace FactorioTech.Core.Services;

[AutoConstructor]
public partial class FbsrClient
{
    /// <summary>
    /// The request body of upstream FBSR's WebAPIService. Unknown keys are silently ignored.
    /// </summary>
    public record RenderRequest
    {
        [JsonPropertyName("blueprint")]
        public string Blueprint { get; init; } = string.Empty;

        // Tells upstream FBSR's WebAPIService to return the rendered PNG
        // bytes directly in the response body instead of a JSON envelope
        // pointing at a hosted image link.
        [JsonPropertyName("return-single-image")]
        public bool ReturnSingleImage { get; init; } = true;

        // Without a limit, the renderer returns up to 37 megapixels, only for us to scale them down.
        // These need fbsr/patches/0003. A renderer without it ignores them.
        [JsonPropertyName("max_width")]
        public int MaxWidth { get; init; } = AppConfig.Rendering.MaxWidth;

        [JsonPropertyName("max_height")]
        public int MaxHeight { get; init; } = AppConfig.Rendering.MaxHeight;

        // Draws at this multiple of the size and shrinks the result, which keeps small details smooth.
        [JsonPropertyName("supersample")]
        public int Supersample { get; init; } = 2;
    }

    [AutoConstructorInject("options.Value", "options", typeof(IOptions<AppConfig>))]
    private readonly AppConfig appConfig;
    private readonly HttpClient httpClient;
    private readonly ILogger<FbsrClient> logger;

    public async Task<Stream> FetchRendering(string blueprint, CancellationToken cancellationToken = default)
    {
        var uri = new Uri(appConfig.FbsrWrapperUri, "/blueprint");
        logger.LogInformation("Fetching rendering from FBSR at {FbsrUrl}", uri);

        var sw = Stopwatch.StartNew();

        // PostAsJsonAsync would send a chunked request, which FBSR's server reads as an empty body
        var body = JsonSerializer.Serialize(new RenderRequest { Blueprint = blueprint });
        using var request = new HttpRequestMessage(HttpMethod.Post, uri)
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        };
        // the image can be several megabytes, so it isn't buffered
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(appConfig.FbsrTimeout);
        var response = await httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);

        if (!response.IsSuccessStatusCode)
        {
            var problem = await response.Content.ReadAsStringAsync();
            logger.LogError("Error response from FBSR {StatusCode} {Problem}", response.StatusCode, problem);
            throw new Exception($"Error response from FBSR: {response.StatusCode}");
        }

        var contentType = response.Content.Headers.ContentType?.MediaType;
        if (contentType != "image/png")
        {
            response.Dispose();
            throw new Exception($"Expected image/png from FBSR, but got {contentType}");
        }

        if (response.Content.Headers.ContentLength == 0)
            throw new Exception("Fetched 0 bytes from FBSR");

        logger.LogInformation("Request to FBSR completed successfully in {Elapsed}", sw.Elapsed);

        return await response.Content.ReadAsStreamAsync(cancellationToken);
    }
}
