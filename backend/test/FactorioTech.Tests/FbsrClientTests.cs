using FactorioTech.Core;
using FactorioTech.Core.Services;
using FactorioTech.Tests.Helpers;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Xunit;

namespace FactorioTech.Tests;

/// <summary>
/// Pins the contract of upstream FBSR's WebAPIService. It ignores unknown keys, so sending the wrong casing
/// makes it return a JSON envelope instead of an image. fbsr/smoke-test.sh verifies the other side of the contract.
/// </summary>
public class FbsrClientTests
{
    private sealed class StubHandler : HttpMessageHandler
    {
        private readonly HttpContent content;
        public HttpRequestMessage? Request { get; private set; }
        public string? Body { get; private set; }
        public long? ContentLength { get; private set; }

        public StubHandler(string mediaType, byte[] body)
        {
            content = new ByteArrayContent(body);
            content.Headers.ContentType = new MediaTypeHeaderValue(mediaType);
        }

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Request = request;
            // read before the body, since buffering it sets the length
            ContentLength = request.Content!.Headers.ContentLength;
            Body = await request.Content.ReadAsStringAsync(cancellationToken);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
        }
    }

    private static FbsrClient CreateClient(HttpMessageHandler handler, TimeSpan? timeout = null) =>
        new(Options.Create(new AppConfig
            {
                FbsrWrapperUri = new Uri("http://fbsr:8080"),
                FbsrTimeout = timeout ?? TimeSpan.FromSeconds(20),
            }),
            new HttpClient(handler), new NullLogger<FbsrClient>());

    [Fact]
    [Trait("Type", "Fast")]
    public async Task RequestsASingleImageFromTheBlueprintEndpoint()
    {
        var handler = new StubHandler("image/png", new byte[] { 1, 2, 3 });

        var rendering = await CreateClient(handler).FetchRendering("0abc");

        rendering.Length.Should().Be(3);
        handler.Request!.Method.Should().Be(HttpMethod.Post);
        handler.Request.RequestUri.Should().Be(new Uri("http://fbsr:8080/blueprint"));

        // the renderer's HTTP server doesn't support chunked requests
        handler.ContentLength.Should().Be(handler.Body!.Length);

        var body = JsonDocument.Parse(handler.Body).RootElement;
        body.GetProperty("blueprint").GetString().Should().Be("0abc");
        body.GetProperty("return-single-image").GetBoolean().Should().BeTrue();
        body.GetProperty("max_width").GetInt32().Should().Be(AppConfig.Rendering.MaxWidth);
        body.GetProperty("max_height").GetInt32().Should().Be(AppConfig.Rendering.MaxHeight);
        body.GetProperty("supersample").GetInt32().Should().Be(2);
    }

    [Fact]
    [Trait("Type", "Fast")]
    public async Task GivesUpWhenTheRendererHangs()
    {
        var hanging = new FakeHttpMessageHandler { Ready = _ => new TaskCompletionSource().Task };
        var client = CreateClient(hanging, TimeSpan.FromMilliseconds(100));

        await client.Awaiting(c => c.FetchRendering("0abc")).Should()
            .ThrowAsync<OperationCanceledException>().WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    [Trait("Type", "Fast")]
    public async Task ThrowsWhenTheResponseIsNotAnImage()
    {
        var handler = new StubHandler("application/json", new byte[] { 1 });

        await CreateClient(handler).Invoking(c => c.FetchRendering("0abc"))
            .Should().ThrowAsync<Exception>().WithMessage("*image/png*application/json*");
    }
}
