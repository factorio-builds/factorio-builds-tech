using Microsoft.Extensions.Caching.Memory;
using SixLabors.ImageSharp.Web;
using SixLabors.ImageSharp.Web.Caching;
using SixLabors.ImageSharp.Web.Resolvers;

namespace FactorioTech.Api.Services;

/// <summary>
///     Keeps processed images in memory, so that they aren't decoded and resized again for every request.
///     The least recently used images are removed when the cache is full.
/// </summary>
public sealed class MemoryImageCache : IImageCache, IDisposable
{
    public const int SizeLimit = 64 * 1024 * 1024;

    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = SizeLimit });

    public Task<IImageCacheResolver?> GetAsync(string key) =>
        Task.FromResult<IImageCacheResolver?>(cache.TryGetValue(key, out CachedImage? image)
            ? new Resolver(cache, key, image!.Metadata)
            : null);

    public async Task SetAsync(string key, Stream stream, ImageCacheMetadata metadata)
    {
        var content = new byte[stream.Length];
        await stream.ReadExactlyAsync(content);

        cache.Set(key, new CachedImage(content, metadata), new MemoryCacheEntryOptions { Size = content.Length });
    }

    public void Dispose() => cache.Dispose();

    private sealed record CachedImage(byte[] Content, ImageCacheMetadata Metadata);

    // ImageSharp holds on to resolvers for a while. They only know the key, to not keep removed images in memory.
    private sealed class Resolver : IImageCacheResolver
    {
        private readonly IMemoryCache cache;
        private readonly string key;
        private readonly ImageCacheMetadata metadata;

        public Resolver(IMemoryCache cache, string key, ImageCacheMetadata metadata)
        {
            this.cache = cache;
            this.key = key;
            this.metadata = metadata;
        }

        public Task<ImageCacheMetadata> GetMetaDataAsync() => Task.FromResult(metadata);

        // ImageSharp processes the image again if this fails
        public Task<Stream> OpenReadAsync() => cache.TryGetValue(key, out CachedImage? image)
            ? Task.FromResult<Stream>(new MemoryStream(image!.Content, writable: false))
            : throw new FileNotFoundException($"Image {key} was removed from the cache");
    }
}
