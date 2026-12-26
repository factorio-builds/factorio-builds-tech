using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;

namespace FactorioTech.Tests.Helpers;

public static class TestImage
{
    /// <summary>
    ///     Creates a black image. The marked area is white, to tell which part of the image a crop kept.
    /// </summary>
    public static byte[] Png(int width, int height, Rectangle marked = default)
    {
        using var image = new Image<L8>(width, height);
        for (var y = marked.Top; y < marked.Bottom; y++)
        for (var x = marked.Left; x < marked.Right; x++)
        {
            image[x, y] = new L8(255);
        }

        using var stream = new MemoryStream();
        image.SaveAsPng(stream);
        return stream.ToArray();
    }

    public static byte[] AnimatedGif(int width, int height, int frames)
    {
        using var image = new Image<Rgba32>(width, height);
        for (var i = 1; i < frames; i++)
        {
            using var frame = new Image<Rgba32>(width, height, new Rgba32((byte)i, 0, 0));
            image.Frames.AddFrame(frame.Frames.RootFrame);
        }

        using var stream = new MemoryStream();
        image.SaveAsGif(stream);
        return stream.ToArray();
    }

    /// <summary>
    ///     Whether the image shows the marked area up to its corners, and nothing else.
    /// </summary>
    public static bool IsAllMarked(byte[] encoded)
    {
        using var image = Image.Load<L8>(encoded);
        return new[] { image[0, 0], image[image.Width - 1, 0], image[0, image.Height - 1], image[image.Width - 1, image.Height - 1] }
            .All(pixel => pixel.PackedValue > 200);
    }
}
