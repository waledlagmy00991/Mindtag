using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Mindtag.Infrastructure.Data.Migrations;

public partial class AddStudentScheduleSessionKind : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "SessionKind",
            table: "StudentScheduleSlots",
            type: "nvarchar(20)",
            maxLength: 20,
            nullable: false,
            defaultValue: "Lecture");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "SessionKind", table: "StudentScheduleSlots");
    }
}
