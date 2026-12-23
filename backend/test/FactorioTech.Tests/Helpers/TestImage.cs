using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;

namespace FactorioTech.Tests.Helpers;

public static class TestImage
{
    public static byte[] Png(int width, int height)
    {
        using var image = new Image<Rgba32>(width, height, new Rgba32(200, 100, 50));
        using var stream = new MemoryStream();
        image.SaveAsPng(stream);
        return stream.ToArray();
    }
}
