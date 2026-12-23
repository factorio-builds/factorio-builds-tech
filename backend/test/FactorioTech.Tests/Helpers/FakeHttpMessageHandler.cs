namespace FactorioTech.Tests.Helpers;

/// <summary>
///     Answers requests to external services, so that tests don't need the network, and records them.
/// </summary>
public sealed class FakeHttpMessageHandler : HttpMessageHandler
{
    public List<(HttpMethod Method, Uri Uri, string Body)> Requests { get; } = new();
    public Func<HttpRequestMessage, HttpResponseMessage> Respond { get; set; } = Reject;

    public void Reset()
    {
        Requests.Clear();
        Respond = Reject;
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content == null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken);
        Requests.Add((request.Method, request.RequestUri!, body));
        return Respond(request);
    }

    private static HttpResponseMessage Reject(HttpRequestMessage request) =>
        throw new InvalidOperationException($"Unexpected request to {request.RequestUri}");
}
