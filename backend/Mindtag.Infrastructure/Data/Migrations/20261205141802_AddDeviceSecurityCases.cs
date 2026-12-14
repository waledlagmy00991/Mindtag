using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mindtag.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddDeviceSecurityCases : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "SecurityReviewSuspendedAtUtc", table: "Users", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<string>(
                name: "SecurityReviewReason", table: "Users", type: "nvarchar(200)", maxLength: 200, nullable: true);
            migrationBuilder.AddColumn<bool>(
                name: "SecurityReviewSuspended", table: "Users", type: "bit", nullable: false, defaultValue: false);

            migrationBuilder.CreateTable(
                name: "DeviceSecurityCases",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FirstUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SecondUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FirstDeviceId = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    SecondDeviceId = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    FirstDeviceFingerprint = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    SecondDeviceFingerprint = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    FirstPlatform = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    SecondPlatform = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    State = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ReviewNote = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    ReviewedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ReviewedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table => table.PrimaryKey("PK_DeviceSecurityCases", x => x.Id));

            migrationBuilder.CreateIndex(
                name: "IX_DeviceSecurityCases_State_CreatedAtUtc",
                table: "DeviceSecurityCases", columns: new[] { "State", "CreatedAtUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "DeviceSecurityCases");
            migrationBuilder.DropColumn(name: "SecurityReviewSuspendedAtUtc", table: "Users");
            migrationBuilder.DropColumn(name: "SecurityReviewReason", table: "Users");
            migrationBuilder.DropColumn(name: "SecurityReviewSuspended", table: "Users");
        }
    }
}
