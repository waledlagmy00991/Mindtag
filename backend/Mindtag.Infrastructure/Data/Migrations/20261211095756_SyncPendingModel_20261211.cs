using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mindtag.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class SyncPendingModel_20261211 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // The scaffolder also emitted a drop of AttendanceRecords.SessionKind, but that column
            // was never present in the deployed schema, so only the real gap is applied here.
            migrationBuilder.AddColumn<string>(
                name: "SessionKind",
                table: "StudentScheduleSlots",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Lecture");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SessionKind",
                table: "StudentScheduleSlots");
        }
    }
}
