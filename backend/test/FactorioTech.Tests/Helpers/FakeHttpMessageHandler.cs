namespace FactorioTech.Tests.Helpers;

/// <summary>
///     Answers requests to external services, so that tests don't need the network.
/// </summary>
public sealed class FakeHttpMessageHandler : HttpMessageHandler
{
    public Func<HttpRequestMessage, HttpResponseMessage> Respond { get; set; } =
        request => throw new InvalidOperationException($"Unexpected request to {request.RequestUri}");

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
        Task.FromResult(Respond(request));
}
