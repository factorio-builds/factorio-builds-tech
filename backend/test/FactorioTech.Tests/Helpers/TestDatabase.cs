using FactorioTech.Core.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Testcontainers.PostgreSql;
using Xunit;

namespace FactorioTech.Tests.Helpers;

/// <summary>
///     Creates databases with the current schema. All tests of a run share one PostgreSQL container, which
///     Testcontainers removes after the run. The migrations run once, and every database is a copy of the result.
/// </summary>
public sealed class TestDatabase : IAsyncLifetime
{
    private const string Template = "template";

    private static readonly Lazy<Task<string>> Server = new(StartServer);

    public async Task InitializeAsync() => await Server.Value;

    public Task DisposeAsync() => Task.CompletedTask;

    /// <summary>
    ///     Creates a database with the current schema and returns its connection string.
    /// </summary>
    public async Task<string> Create()
    {
        var server = await Server.Value;
        var name = $"test-{Guid.NewGuid()}";

        await using var connection = new NpgsqlConnection(server);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = $"""CREATE DATABASE "{name}" TEMPLATE "{Template}" """;
        await command.ExecuteNonQueryAsync();

        return WithDatabase(server, name);
    }

    private static async Task<string> StartServer()
    {
        var container = new PostgreSqlBuilder("postgres:latest").Build();
        await container.StartAsync();
        var server = container.GetConnectionString();

        // a database can only be copied while nothing is connected to it, so don't keep the connection in a pool
        var template = new NpgsqlConnectionStringBuilder(WithDatabase(server, Template)) { Pooling = false };
        await using var dbContext = AppDbContextFactory.CreateDbContext(template.ToString());
        await dbContext.Database.MigrateAsync();

        return server;
    }

    private static string WithDatabase(string connectionString, string database) =>
        new NpgsqlConnectionStringBuilder(connectionString) { Database = database }.ToString();
}
