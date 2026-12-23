using FactorioTech.Core.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Testcontainers.PostgreSql;
using Xunit;

namespace FactorioTech.Tests.Helpers;

/// <summary>
///     A PostgreSQL container. It holds any number of databases, so tests that need an empty one don't need
///     a container each.
/// </summary>
public sealed class TestDatabase : IAsyncLifetime
{
    private readonly PostgreSqlContainer container = new PostgreSqlBuilder("postgres:latest").Build();

    public async Task InitializeAsync() => await container.StartAsync();

    public async Task DisposeAsync() => await container.DisposeAsync();

    /// <summary>
    ///     Creates a database with the current schema and returns its connection string.
    /// </summary>
    public async Task<string> Create()
    {
        var connectionString = new NpgsqlConnectionStringBuilder(container.GetConnectionString())
        {
            Database = $"test-{Guid.NewGuid()}",
        }.ToString();

        await using var dbContext = AppDbContextFactory.CreateDbContext(connectionString);
        await dbContext.Database.MigrateAsync();

        return connectionString;
    }
}
