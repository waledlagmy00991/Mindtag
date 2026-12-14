using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mindtag.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class EnforceOpenAlertDeduplication : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_SecurityAlerts_DeduplicationKey",
                table: "SecurityAlerts",
                column: "DeduplicationKey",
                unique: true,
                filter: "[State] <> N'Resolved'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_SecurityAlerts_DeduplicationKey",
                table: "SecurityAlerts");
        }
    }
}
