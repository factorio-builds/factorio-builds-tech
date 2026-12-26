namespace FactorioTech.Core.Data;

public static class DatabaseConnection
{
    /// <summary>
    ///     PostgreSQL accepts 100 connections by default, and Npgsql opens up to 100 for each application. With that,
    ///     a busy API gets errors and takes the connections that the identity server needs for logins.
    /// </summary>
    public const int MaxPoolSize = 40;

    /// <summary>
    ///     Limits the number of connections, unless the connection string has a limit of its own.
    /// </summary>
    public static string WithPoolLimit(string? connectionString) =>
        // the last value of a setting counts
        $"Maximum Pool Size={MaxPoolSize};{connectionString}";
}
