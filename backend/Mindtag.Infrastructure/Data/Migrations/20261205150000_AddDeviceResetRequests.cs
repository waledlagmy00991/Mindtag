using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mindtag.Infrastructure.Data.Migrations;

public partial class AddDeviceResetRequests : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "DeviceResetRequests",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                CurrentDeviceId = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                NewDeviceId = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                DeviceFingerprint = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                Platform = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                State = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                ReviewNote = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                ReviewedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                ReviewedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
            },
            constraints: table => table.PrimaryKey("PK_DeviceResetRequests", x => x.Id));

        migrationBuilder.CreateIndex("IX_DeviceResetRequests_State_CreatedAtUtc", "DeviceResetRequests", new[] { "State", "CreatedAtUtc" });
        migrationBuilder.CreateIndex("IX_DeviceResetRequests_UserId_State", "DeviceResetRequests", new[] { "UserId", "State" });
        migrationBuilder.CreateIndex("IX_DeviceResetRequests_OnePendingPerUser", "DeviceResetRequests", "UserId", unique: true, filter: "[State] = N'Pending'");
    }

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropTable("DeviceResetRequests");
}
