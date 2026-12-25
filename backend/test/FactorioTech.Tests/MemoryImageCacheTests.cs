using FactorioTech.Api.Services;
using FluentAssertions;
using SixLabors.ImageSharp.Web;
using Xunit;

namespace FactorioTech.Tests;

public class MemoryImageCacheTests : IDisposable
{
    private const int OneMegabyte = 1024 * 1024;

    private readonly MemoryImageCache cache = new();

    [Fact]
    public async Task ShouldReturnTheSameImage()
    {
        await Set("cover", new byte[] { 1, 2, 3 });

        var image = await cache.GetAsync("cover");

        using var content = new MemoryStream();
        await (await image!.OpenReadAsync()).CopyToAsync(content);
        content.ToArray().Should().Equal(1, 2, 3);
        (await image.GetMetaDataAsync()).ContentLength.Should().Be(3);
    }

    [Fact]
    public async Task ShouldStayWithinItsLimit()
    {
        var count = 2 * MemoryImageCache.SizeLimit / OneMegabyte;
        for (var i = 0; i < count; i++)
        {
            await Set($"cover-{i}", new byte[OneMegabyte]);
        }

        var cached = 0;
        for (var i = 0; i < count; i++)
        {
            cached += await cache.GetAsync($"cover-{i}") != null ? 1 : 0;
        }

        cached.Should().BeInRange(1, MemoryImageCache.SizeLimit / OneMegabyte);
    }

    public void Dispose() => cache.Dispose();

    private async Task Set(string key, byte[] content) =>
        await cache.SetAsync(key, new MemoryStream(content),
            new ImageCacheMetadata(DateTime.UtcNow, DateTime.UtcNow, "image/jpeg", TimeSpan.FromDays(7), content.Length));
}
