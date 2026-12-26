namespace FactorioTech.Core;

public class AppConfig
{
    public static class Cover
    {
        public const int Width = 800;
        public const int Height = 800;

        // About 250 MB once decoded. The website shrinks photos and screenshots before it uploads them.
        public const int MaxUploadPixels = 64_000_000;
    }

    public static class Rendering
    {
        public const int MaxWidth = 1440;
        public const int MaxHeight = 1440;

        // The renderer doesn't limit concurrent requests itself. More than one, so that a slow rendering
        // doesn't hold up all others.
        public const int MaxConcurrentRequests = 2;

        // A renderer that doesn't know our size limit returns up to 37 megapixels, about 150 MB once decoded.
        public const int MaxConcurrentProcessing = 1;

        // Includes the time spent waiting for other renderings
        public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(100);
    }

    public static class Policies
    {
        public static class Slug
        {
            public const int MinimumLength = 3;
            public const int MaximumLength = 100;
            public const string AllowedCharacters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-";
            public const string AllowedCharactersRegex = "[a-zA-Z0-9_-]+";
            public const string Blocklist = "account,admin,administrator,delete,edit,import,build,raw";
        }

        public static class Description
        {
            // The website renders the Markdown for every visitor on one thread. That takes up to 0.5 s for a
            // text of this length, and quadratically longer for a longer one.
            public const int MaximumLength = 20_000;
        }

        public class BlueprintString
        {
            // base64 with a leading 0
            public const string AllowedCharactersRegex = "^0(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{4})$";
        }
    }

    public static class StorageContainers
    {
        public static string Data = "data";
        public static string Factorio = "factorio";
    }

    public Uri BlueprintEditorUri { get; init; } = new("https://teoxoy.github.io/factorio-blueprint-editor");
    public Uri FbsrWrapperUri { get; init; } = new("http://localhost:8080");
    public Uri WebUri { get; init; } = new("http://localhost:3000");
    public Uri ApiUri { get; init; } = new("https://localhost:5101");
    public Uri IdentityUri { get; init; } = new("https://localhost:5001");
    public Uri SeedDataUri { get; init; } = new("https://gist.githubusercontent.com/dstockhammer/7a6daae8992cd287a6f433e155ef8e9c/raw/seed.json");

    /// <summary>
    ///     How long the renderer may take for one blueprint. A large one takes about a second. A request that hangs
    ///     holds up others, because only a few are sent at the same time.
    /// </summary>
    public TimeSpan FbsrTimeout { get; init; } = TimeSpan.FromSeconds(20);

    /// <summary>
    ///     Holds the keys that sign and encrypt tokens. Has to survive restarts, or everyone is logged out.
    /// </summary>
    public string ProtectedDataDir { get; init; } = Path.Join(AppContext.BaseDirectory, "protected");

    public string FactorioVersion { get; set; } = "1.1.61";
}
