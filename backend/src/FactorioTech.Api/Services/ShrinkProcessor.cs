using SixLabors.ImageSharp.Web;
using SixLabors.ImageSharp.Web.Commands;
using SixLabors.ImageSharp.Web.Processors;
using System.Globalization;

namespace FactorioTech.Api.Services;

/// <summary>
///     Resizes images like <see cref="ResizeWebProcessor" />, but keeps the size of an image that is narrower than
///     the requested width. Enlarging it adds bytes but no detail.
/// </summary>
public class ShrinkProcessor : IImageWebProcessor
{
    private readonly ResizeWebProcessor resize = new();

    public IEnumerable<string> Commands => resize.Commands;

    public FormattedImage Process(FormattedImage image, ILogger logger, CommandCollection commands,
        CommandParser parser, CultureInfo culture) =>
        parser.ParseValue<int>(commands.GetValueOrDefault(ResizeWebProcessor.Width), culture) > image.Image.Width
            ? image
            : resize.Process(image, logger, commands, parser, culture);

    public bool RequiresTrueColorPixelFormat(CommandCollection commands, CommandParser parser, CultureInfo culture) =>
        resize.RequiresTrueColorPixelFormat(commands, parser, culture);
}
