using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FactorioTech.Core.Data.Migrations
{
    public partial class CountFollowers : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // nothing updated the column before
            migrationBuilder.Sql(@"
                UPDATE ""Builds"" SET ""FollowerCount"" =
                    (SELECT COUNT(*) FROM ""Favorites"" WHERE ""Favorites"".""BuildId"" = ""Builds"".""BuildId"")");
        }

        protected override void Down(MigrationBuilder migrationBuilder) { }
    }
}
