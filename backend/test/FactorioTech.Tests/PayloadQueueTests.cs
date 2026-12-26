using FactorioTech.Core.Services;
using FluentAssertions;
using Xunit;

namespace FactorioTech.Tests;

[Trait("Type", "Fast")]
public class PayloadQueueTests
{
    private static readonly string Small = new('0', PayloadQueue.LargePayloadLength - 1);
    private static readonly string Large = new('0', PayloadQueue.LargePayloadLength);

    private readonly PayloadQueue queue = new();
    private readonly TaskCompletionSource<int> first = new();

    [Fact]
    public async Task LargePayloadsShouldWaitForEachOther()
    {
        var hasStarted = false;
        var running = queue.Run(Large, () => first.Task, default);
        var waiting = queue.Run(Large, () =>
        {
            hasStarted = true;
            return Task.FromResult(2);
        }, default);

        hasStarted.Should().BeFalse();
        first.SetResult(1);

        (await running).Should().Be(1);
        (await waiting).Should().Be(2);
    }

    [Fact]
    public async Task SmallPayloadsShouldNotWait()
    {
        var running = queue.Run(Large, () => first.Task, default);

        (await queue.Run(Small, () => Task.FromResult(2), default)).Should().Be(2);

        first.SetResult(1);
        await running;
    }

    [Fact]
    public async Task AFailureShouldNotBlockTheNextOne()
    {
        var failing = () => queue.Run<int>(Large, () => throw new InvalidOperationException(), default);
        await failing.Should().ThrowAsync<InvalidOperationException>();

        (await queue.Run(Large, () => Task.FromResult(2), default)).Should().Be(2);
    }

    [Fact]
    public async Task ShouldGiveUpItsPlaceWhenTheClientIsGone()
    {
        using var client = new CancellationTokenSource();
        var running = queue.Run(Large, () => first.Task, default);
        var gone = queue.Run(Large, () => Task.FromResult(2), client.Token);

        client.Cancel();
        await gone.Invoking(x => x).Should().ThrowAsync<OperationCanceledException>();

        first.SetResult(1);
        await running;
        (await queue.Run(Large, () => Task.FromResult(3), default)).Should().Be(3);
    }
}
