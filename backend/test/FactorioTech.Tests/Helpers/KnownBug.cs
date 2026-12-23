namespace FactorioTech.Tests.Helpers;

public static class KnownBug
{
    /// <summary>
    ///     Passes as long as the assertion fails, and fails once the bug is fixed. Only wrap the
    ///     assertion, so that a failure in the steps before it still fails the test.
    /// </summary>
    public static async Task ShouldStillFail(string cause, Func<Task> assertion)
    {
        try
        {
            await assertion();
        }
        catch (Exception)
        {
            return;
        }

        throw new InvalidOperationException($"Fixed, so remove KnownBug around the assertion: {cause}");
    }
}
