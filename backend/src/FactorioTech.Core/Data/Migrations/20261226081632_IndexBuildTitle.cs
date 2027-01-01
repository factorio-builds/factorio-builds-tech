using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FactorioTech.Core.Data.Migrations
{
    /// <inheritdoc />
    public partial class IndexBuildTitle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_Builds_Title",
                table: "Builds",
                column: "Title");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Builds_Title",
                table: "Builds");
        }
    }
}
