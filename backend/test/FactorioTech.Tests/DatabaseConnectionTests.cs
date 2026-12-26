using FactorioTech.Core.Data;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace FactorioTech.Tests;

[Trait("Type", "Fast")]
public class DatabaseConnectionTests
{
    [Theory]
    [InlineData("Host=db;Password=a", 40)]
    [InlineData("Host=db;Password=a;Maximum Pool Size=7", 7)]
    [InlineData("Host=db;Password=a;MaxPoolSize=7", 7)]
    public void PoolLimit_ShouldOnlyBeTheDefault(string connectionString, int expected)
    {
        var result = new NpgsqlConnectionStringBuilder(DatabaseConnection.WithPoolLimit(connectionString));

        result.MaxPoolSize.Should().Be(expected);
        result.Host.Should().Be("db");
        result.Password.Should().Be("a");
    }
}
