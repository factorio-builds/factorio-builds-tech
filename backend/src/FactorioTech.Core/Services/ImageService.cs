using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using FactorioTech.Core.Data;
using FactorioTech.Core.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats;
using SixLabors.ImageSharp.Formats.Bmp;
using SixLabors.ImageSharp.Formats.Gif;
using SixLabors.ImageSharp.Formats.Jpeg;
using SixLabors.ImageSharp.Formats.Pbm;
using SixLabors.ImageSharp.Formats.Png;
using SixLabors.ImageSharp.Formats.Tga;
using SixLabors.ImageSharp.Formats.Tiff;
using SixLabors.ImageSharp.Formats.Webp;
using SixLabors.ImageSharp.Metadata;
using SixLabors.ImageSharp.Processing;
using System.ComponentModel.DataAnnotations;

namespace FactorioTech.Core.Services;

[AutoConstructor]
public partial class ImageService
{
    public sealed class CropRectangle
    {
        [Required]
        [Range(0, int.MaxValue)]
        public int X { get; set; }

        [Required]
        [Range(0, int.MaxValue)]
        public int Y { get; set; }

        [Required]
        [Range(1, int.MaxValue)]
        public int Width { get; set; }

        [Required]
        [Range(1, int.MaxValue)]
        public int Height { get; set; }
    }

    private static readonly Configuration CoverConfiguration = CreateCoverConfiguration();

    private readonly ILogger<ImageService> logger;
    private readonly AppDbContext dbContext;
    private readonly FbsrClient fbsrClient;
    private readonly RenderingQueue renderingQueue;
    private readonly BlobServiceClient blobServiceClient;

    public async Task<BlobClient?> GetCover(string imageId)
    {
        var containerClient = blobServiceClient.GetBlobContainerClient(AppConfig.StorageContainers.Data);
        var blobClient = containerClient.GetBlobClient(GetCoverBlobPath(imageId));
        if (await blobClient.ExistsAsync())
            return blobClient;

        return null;
    }

    public async Task<BlobClient?> GetOrCreateRendering(Hash hash)
    {
        var containerClient = blobServiceClient.GetBlobContainerClient(AppConfig.StorageContainers.Data);
        var blobClient = containerClient.GetBlobClient(GetRenderingBlobPath(hash));
        if (await blobClient.ExistsAsync())
            return blobClient;

        return await renderingQueue.Run(hash, () => CreateRendering(hash, containerClient, blobClient));
    }

    private async Task<BlobClient?> CreateRendering(Hash hash, BlobContainerClient containerClient, BlobClient blobClient)
    {
        await containerClient.CreateIfNotExistsAsync(PublicAccessType.Blob);

        var payload = await dbContext.Payloads.AsNoTracking()
            .FirstOrDefaultAsync(x => x.Hash == hash);

        if (payload == null)
        {
            logger.LogWarning("Payload for {Hash} not found", hash);
            return null;
        }

        return await SaveRendering(blobClient, payload);
    }

    private async Task<BlobClient?> SaveRendering(BlobClient blobClient, Payload payload)
    {
        if (payload.Type != PayloadType.Blueprint)
        {
            logger.LogWarning("Tried to create a rendering for {Hash}, but the payload is not blueprint: {Type}",
                payload.Hash, payload.Type);
            return null;
        }

        logger.LogInformation("Creating rendering for {Hash}", payload.Hash);

        if (await blobClient.ExistsAsync())
        {
            logger.LogWarning("Attempted to save new blueprint rendering with hash {Hash}, but the file already exists at {BlobUri}",
                payload.Hash, blobClient.Uri);
            return blobClient;
        }

        try
        {
            using var timeout = new CancellationTokenSource(AppConfig.Rendering.Timeout);
            using var request = await renderingQueue.EnterRequest(timeout.Token);
            await using var imageData = await fbsrClient.FetchRendering(payload.Encoded, timeout.Token);
            using var processing = await renderingQueue.EnterProcessing(timeout.Token);
            using var image = await Image.LoadAsync(imageData, timeout.Token);
            using var processedImage = new MemoryStream();

            // only needed if the renderer doesn't know the size limit that FbsrClient sends
            if (image.Width > AppConfig.Rendering.MaxWidth || image.Height > AppConfig.Rendering.MaxHeight)
            {
                image.Mutate(x => x.Resize(new ResizeOptions
                {
                    Size = new Size(AppConfig.Rendering.MaxWidth, AppConfig.Rendering.MaxHeight),
                    Mode = ResizeMode.Max,
                }));
            }

            // quantize to 8bit to reduce size by about 50% (this is lossy but worth it)
            await image.SaveAsPngAsync(processedImage, new PngEncoder
            {
                ColorType = PngColorType.Palette,
                CompressionLevel = PngCompressionLevel.BestCompression,
                IgnoreMetadata = true,
            });

            processedImage.Position = 0;
            await blobClient.UploadAsync(processedImage, new BlobHttpHeaders
            {
                ContentType = "image/png",
            });

            var fileSize = processedImage.Length;
            if (fileSize == 0)
                throw new Exception($"Wrote 0 bytes to for {payload.Hash}");

            logger.LogInformation("Saved rendering for {Hash}: {Width}x{Height} - {FileSize} bytes",
                payload.Hash, image.Width, image.Height, fileSize);

            return blobClient;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to fetch or save blueprint rendering for {Hash}", payload.Hash);
            return null;
        }
    }

    public async Task DeleteRendering(Hash hash)
    {
        var containerClient = blobServiceClient.GetBlobContainerClient(AppConfig.StorageContainers.Data);
        var blobClient = containerClient.GetBlobClient(GetRenderingBlobPath(hash));
        if (await blobClient.DeleteIfExistsAsync())
        {
            logger.LogInformation("Deleted rendering for {Hash}", hash);
        }
    }

    public async Task<ITempCoverHandle> SaveCroppedCover(Hash hash, CropRectangle? crop = null)
    {
        var rendering = await GetOrCreateRendering(hash);
        if (rendering == null)
        {
            throw new Exception($"Failed to load rendering with hash {hash} to create blueprint image");
        }
        else
        {
            return await SaveCroppedCover(await rendering.OpenReadAsync(), crop);
        }
    }

    public async Task<ITempCoverHandle> SaveCroppedCover(Stream stream, CropRectangle? crop = null)
    {
        using var processedImage = new MemoryStream();
        var (size, format) = await ProcessCover(stream, crop, processedImage);

        var imageId = await NanoidDotNet.Nanoid.GenerateAsync("0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ");
        var containerClient = blobServiceClient.GetBlobContainerClient(AppConfig.StorageContainers.Data);
        await containerClient.CreateIfNotExistsAsync(PublicAccessType.Blob);

        var blobClient = containerClient.GetBlobClient(GetCoverBlobPath(imageId));

        processedImage.Position = 0;
        await blobClient.UploadAsync(processedImage, new BlobHttpHeaders
        {
            ContentType = format.DefaultMimeType,
        });

        var meta = new ImageMeta(imageId, size.Width, size.Height, processedImage.Length);
        return new TempCoverHandle(meta, containerClient, logger);
    }

    private async Task<(Size Size, IImageFormat Format)> ProcessCover(Stream stream, CropRectangle? crop, Stream output)
    {
        using var buffer = new MemoryStream();
        if (!stream.CanSeek)
        {
            // a download can be read only once
            await stream.CopyToAsync(buffer);
            buffer.Position = 0;
            stream = buffer;
        }

        // a small file can hold a huge image, so check the size before decoding it
        var info = await Image.IdentifyAsync(CoverConfiguration, stream);
        if (info != null && (long)info.Width * info.Height > AppConfig.Cover.MaxUploadPixels)
            throw new Exception($"The image has {info.Width}x{info.Height} pixels, which is too large.");

        stream.Position = 0;

        using var processing = await renderingQueue.EnterProcessing(CancellationToken.None);
        var (image, format) = await Image.LoadWithFormatAsync(CoverConfiguration, stream);
        using (image)
        {
            var resize = new ResizeOptions
            {
                Size = new Size(AppConfig.Cover.Width, AppConfig.Cover.Width),
                Mode = ResizeMode.Max,
            };

            image.Mutate(x =>
            {
                x.AutoOrient();

                if (crop != null)
                    x.Crop(new Rectangle(crop.X, crop.Y, crop.Width, crop.Height));

                x.Resize(resize);
            });

            await image.SaveAsync(output, format);
            return (image.Size(), format);
        }
    }

    // Decodes only the first frame of an animation: the website shows covers as JPEG, and the frames of a short
    // screen recording take more than a gigabyte.
    private static Configuration CreateCoverConfiguration()
    {
        // not a clone of the default configuration, which would share its decoders
        var configuration = new Configuration(new PngConfigurationModule(), new JpegConfigurationModule(),
            new GifConfigurationModule(), new WebpConfigurationModule(), new BmpConfigurationModule(),
            new TiffConfigurationModule(), new TgaConfigurationModule(), new PbmConfigurationModule());
        configuration.ImageFormatsManager.SetDecoder(GifFormat.Instance, new GifDecoder { DecodingMode = FrameDecodingMode.First });
        configuration.ImageFormatsManager.SetDecoder(TiffFormat.Instance, new TiffDecoder { DecodingMode = FrameDecodingMode.First });
        return configuration;
    }

    public static string GetRenderingBlobPath(Hash hash) => $"renderings/{hash}";

    public static string GetCoverBlobPath(string imageId) => $"covers/{imageId}";
}
