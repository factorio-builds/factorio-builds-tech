using Azure.Storage.Blobs;
using FactorioTech.Core;
using FactorioTech.Core.Domain;
using FactorioTech.Core.Services;
using FluentAssertions;
using Xunit;

namespace FactorioTech.Tests;

[Trait("Type", "Fast")]
public class RenderingQueueTests
{
    private static readonly Hash HashA = Hash.Compute("a");
    private static readonly Hash HashB = Hash.Compute("b");

    private readonly RenderingQueue queue = new();
    private readonly BlobClient blob = new(new Uri("http://storage.test/data/renderings/a"));

    [Fact]
    public async Task ConcurrentCallsForTheSameHash_ShouldShareTheResult()
    {
        var result = new TaskCompletionSource<BlobClient?>();
        var started = 0;
        Task<BlobClient?> Create()
        {
            started++;
            return result.Task;
        }

        var calls = Enumerable.Range(0, 10).Select(_ => queue.Run(HashA, Create)).ToArray();
        var other = queue.Run(HashB, () => Task.FromResult<BlobClient?>(null));

        (await other).Should().BeNull();
        result.SetResult(blob);

        (await Task.WhenAll(calls)).Should().AllSatisfy(r => r.Should().BeSameAs(blob));
        started.Should().Be(1);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Failure_ShouldReachEveryCaller_AndNotTheNextOne(bool synchronous)
    {
        var release = new TaskCompletionSource();
        async Task<BlobClient?> Fail()
        {
            if (!synchronous)
                await release.Task;
            throw new InvalidOperationException("storage is down");
        }

        var calls = Enumerable.Range(0, 3).Select(_ => queue.Run(HashA, Fail)).ToArray();
        release.SetResult();

        foreach (var call in calls)
        {
            await call.Awaiting(c => c).Should().ThrowAsync<InvalidOperationException>();
        }

        (await queue.Run(HashA, () => Task.FromResult<BlobClient?>(blob))).Should().BeSameAs(blob);
    }

    [Fact]
    public async Task Requests_ShouldBeLimited_AndLetTheNextOneIn()
    {
        var taken = new List<IDisposable>();
        for (var i = 0; i < AppConfig.Rendering.MaxConcurrentRequests; i++)
        {
            taken.Add(await queue.EnterRequest(CancellationToken.None));
        }

        // giving up must not use up a slot
        using var timeout = new CancellationTokenSource();
        var givesUp = queue.EnterRequest(timeout.Token);
        var next = queue.EnterRequest(CancellationToken.None);
        await timeout.CancelAsync();
        await givesUp.Awaiting(s => s).Should().ThrowAsync<OperationCanceledException>();
        next.IsCompleted.Should().BeFalse();

        taken[0].Dispose();
        using var slot = await next.WaitAsync(TimeSpan.FromSeconds(10));
    }
}
