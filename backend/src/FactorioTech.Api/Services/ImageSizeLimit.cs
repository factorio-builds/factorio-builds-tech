using FactorioTech.Core;
using SixLabors.ImageSharp.Web.Commands;
using SixLabors.ImageSharp.Web.Middleware;

namespace FactorioTech.Api.Services;

/// <summary>
///     Limits image processing to what the website asks for: <c>?width=500&amp;format=jpg&amp;quality=75</c>, where
///     the width is a multiple of 100 up to the width of a stored cover. Otherwise anybody could request an image
///     of any size, which costs a lot of CPU time, memory and traffic.
/// </summary>
public static class ImageSizeLimit
{
    private const int WidthStep = 100;

    // compared as text, so that "0500" or "+500" aren't additional ways to request the same image
    private static readonly HashSet<string> AllowedWidths = Enumerable.Range(1, AppConfig.Cover.Width / WidthStep)
        .Select(step => $"{step * WidthStep}")
        .ToHashSet();

    /// <summary>
    ///     Drops the commands of any other request. It's answered with the stored image, so old links still work.
    /// </summary>
    public static Task Apply(ImageCommandContext context)
    {
        if (!IsAllowed(context.Commands))
        {
            context.Commands.Clear();
        }

        return Task.CompletedTask;
    }

    private static bool IsAllowed(CommandCollection commands) =>
        commands.Count == 3
        && commands.TryGetValue("width", out string? width) && AllowedWidths.Contains(width)
        && commands.TryGetValue("format", out string? format) && format == "jpg"
        && commands.TryGetValue("quality", out string? quality) && quality == "75";
}
