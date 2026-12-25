using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FactorioTech.Core.Data.Migrations
{
    /// <inheritdoc />
    public partial class IndexBuildSlug : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // fails without changing anything if two builds share an owner slug and a slug. to list them:
            // SELECT "NormalizedOwnerSlug", "NormalizedSlug", array_agg("BuildId") FROM "Builds"
            // GROUP BY 1, 2 HAVING COUNT(*) > 1
            migrationBuilder.CreateIndex(
                name: "IX_Builds_NormalizedOwnerSlug_NormalizedSlug",
                table: "Builds",
                columns: new[] { "NormalizedOwnerSlug", "NormalizedSlug" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Builds_NormalizedOwnerSlug_NormalizedSlug",
                table: "Builds");
        }
    }
}
