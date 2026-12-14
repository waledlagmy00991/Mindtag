using Mindtag.Core.Entities;
using Mindtag.Infrastructure.Services;
using Xunit;
using MindtagDayOfWeek = Mindtag.Core.Enums.DayOfWeek;

namespace Mindtag.Tests;

public sealed class SessionScheduleAndLocationTests
{
    [Fact]
    public void FindActiveScheduleSlot_returns_slot_during_four_hour_window()
    {
        var schedules = new List<CourseSchedule>
        {
            new()
            {
                Id = Guid.NewGuid(),
                DayOfWeek = MindtagDayOfWeek.Wednesday,
                StartTime = new TimeSpan(10, 0, 0),
                EndTime = new TimeSpan(12, 0, 0),
                Room = "Hall B"
            }
        };

        // 2026-12-09 is a Wednesday
        var atStart = new DateTime(2026, 12, 9, 10, 0, 0);
        var threeHoursIn = new DateTime(2026, 12, 9, 13, 59, 0);

        Assert.NotNull(SessionService.FindActiveScheduleSlot(schedules, atStart, 4));
        Assert.NotNull(SessionService.FindActiveScheduleSlot(schedules, threeHoursIn, 4));
    }

    [Fact]
    public void FindActiveScheduleSlot_blocks_before_start_after_four_hours_and_wrong_day()
    {
        var schedules = new List<CourseSchedule>
        {
            new()
            {
                Id = Guid.NewGuid(),
                DayOfWeek = MindtagDayOfWeek.Wednesday,
                StartTime = new TimeSpan(10, 0, 0),
                EndTime = new TimeSpan(12, 0, 0),
                Room = "Hall B"
            }
        };

        var beforeStart = new DateTime(2026, 12, 9, 9, 59, 0);
        var afterFourHours = new DateTime(2026, 12, 9, 14, 0, 0);
        var wrongDay = new DateTime(2026, 12, 10, 10, 30, 0); // Thursday

        Assert.Null(SessionService.FindActiveScheduleSlot(schedules, beforeStart, 4));
        Assert.Null(SessionService.FindActiveScheduleSlot(schedules, afterFourHours, 4));
        Assert.Null(SessionService.FindActiveScheduleSlot(schedules, wrongDay, 4));
    }

    [Fact]
    public void FindActiveScheduleSlot_handles_midnight_overflow_cleanly()
    {
        var schedules = new List<CourseSchedule>
        {
            new()
            {
                Id = Guid.NewGuid(),
                DayOfWeek = MindtagDayOfWeek.Wednesday,
                StartTime = new TimeSpan(22, 0, 0),
                EndTime = new TimeSpan(23, 30, 0),
                Room = "Evening Hall"
            }
        };

        var afterMidnightInside = new DateTime(2026, 12, 10, 1, 30, 0); // Thursday 01:30 (3.5h after Wed 22:00)
        var afterMidnightClosed = new DateTime(2026, 12, 10, 2, 0, 0);  // Thursday 02:00 (4.0h after Wed 22:00)

        Assert.NotNull(SessionService.FindActiveScheduleSlot(schedules, afterMidnightInside, 4));
        Assert.Null(SessionService.FindActiveScheduleSlot(schedules, afterMidnightClosed, 4));
    }

    [Fact]
    public void ToMindtagDay_maps_sunday_and_monday_accurately()
    {
        Assert.Equal(MindtagDayOfWeek.Monday, SessionService.ToMindtagDay(System.DayOfWeek.Monday));
        Assert.Equal(MindtagDayOfWeek.Wednesday, SessionService.ToMindtagDay(System.DayOfWeek.Wednesday));
        Assert.Equal(MindtagDayOfWeek.Sunday, SessionService.ToMindtagDay(System.DayOfWeek.Sunday));
    }
}
