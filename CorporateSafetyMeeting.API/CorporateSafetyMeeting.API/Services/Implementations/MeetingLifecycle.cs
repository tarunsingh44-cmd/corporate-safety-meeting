using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

internal static class MeetingLifecycle
{
    // Existing columns are timestamp without time zone. New event clocks explicitly store UTC.
    public static DateTime UtcNow() => new(DateTime.UtcNow.Ticks / 10 * 10, DateTimeKind.Unspecified);

    public const string DefaultTimeZone = "Asia/Kolkata";

    // Accepts IANA names only (as schedules do), defaulting blank values to the application zone.
    public static string NormalizeTimeZone(string? zone)
    {
        var value = string.IsNullOrWhiteSpace(zone) ? DefaultTimeZone : zone.Trim();
        if (value.Length > 100 || value != "UTC" && !TimeZoneInfo.TryConvertIanaIdToWindowsId(value, out _))
            throw new RequestValidationException("Enter a valid IANA time zone, such as Asia/Kolkata or UTC.");
        try { TimeZoneInfo.FindSystemTimeZoneById(value); }
        catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException)
        { throw new RequestValidationException("Enter a valid IANA time zone, such as Asia/Kolkata or UTC."); }
        return value;
    }

    public static TimeZoneInfo Zone(MeetingOccurrence meeting) => TimeZoneInfo.FindSystemTimeZoneById(meeting.TimeZone);

    // Converts a stored local schedule clock to UTC in the meeting's zone. A clock skipped by a daylight-saving
    // jump is moved forward an hour so it still converts (schedules reject such clocks on entry anyway).
    public static DateTime ToUtc(MeetingOccurrence meeting, DateTime local)
    {
        var zone = Zone(meeting); var clock = DateTime.SpecifyKind(local, DateTimeKind.Unspecified);
        if (zone.IsInvalidTime(clock)) clock = clock.AddHours(1);
        return DateTime.SpecifyKind(TimeZoneInfo.ConvertTimeToUtc(clock, zone), DateTimeKind.Unspecified);
    }

    public static async Task<MeetingOccurrence?> LockAsync(ApplicationDbContext db, long id)
    {
        var meeting = (await db.MeetingOccurrences.FromSqlInterpolated($"""
            SELECT * FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId" = {id} FOR UPDATE
            """).ToListAsync()).SingleOrDefault();
        if (meeting is not null)
        {
            await db.Entry(meeting).Reference(x => x.MeetingStatus).LoadAsync();
            await db.Entry(meeting).Reference(x => x.MeetingSeries).LoadAsync();
        }
        return meeting;
    }

    // Start window: from StartEarly before the scheduled start until StartLate after the scheduled end, in the
    // meeting's own time zone. A meeting never started by then is "overdue": reschedule or cancel it instead.
    // Set Meetings:EnforceStartWindow=false to disable (the contract-test harness does, to start far-future fixtures).
    public static bool EnforceStartWindow { get; set; } = true;
    // Generation never creates meetings that have already ended (Meetings:SkipPastOccurrences, default true).
    public static bool SkipPastOccurrences { get; set; } = true;
    public static readonly TimeSpan StartEarly = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan StartLate = TimeSpan.FromHours(2);

    private static bool Pristine(MeetingOccurrence m) => !m.ActualStartDateTime.HasValue && !m.ActualEndDateTime.HasValue &&
        !m.CancelledOn.HasValue && !m.CancelledBy.HasValue && string.IsNullOrEmpty(m.CancellationReason);

    public static (DateTime OpensUtc, DateTime ClosesUtc)? StartWindow(MeetingOccurrence meeting)
    {
        try { return (ToUtc(meeting, meeting.ScheduledStartDateTime) - StartEarly, ToUtc(meeting, meeting.ScheduledEndDateTime) + StartLate); }
        catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException or ArgumentException) { return null; }
    }

    // Not started, and the latest allowed start has passed.
    public static bool IsOverdue(MeetingOccurrence meeting) =>
        meeting.MeetingStatus?.IsDeleted == 'N' && meeting.MeetingStatus.StatusName is "Scheduled" or "Draft" && Pristine(meeting) &&
        StartWindow(meeting) is { } window && UtcNow() > window.ClosesUtc;

    private static bool StartOpen(MeetingOccurrence meeting)
    {
        if (!EnforceStartWindow || StartWindow(meeting) is not { } window) return true;
        var now = UtcNow(); return now >= window.OpensUtc && now <= window.ClosesUtc;
    }

    public static List<string> AllowedActions(MeetingOccurrence meeting)
    {
        if (meeting.MeetingStatus?.IsDeleted != 'N') return [];
        var pristine = Pristine(meeting);
        var activeSeries = meeting.MeetingSeries?.IsActive == 'Y';
        return meeting.MeetingStatus.StatusName switch {
            "Scheduled" when pristine => !activeSeries ? ["cancel"] : StartOpen(meeting) ? ["start", "reschedule", "cancel"] : ["reschedule", "cancel"],
            "Draft" when pristine => activeSeries ? ["reschedule", "cancel"] : ["cancel"],
            "Active" when meeting.ActualStartDateTime.HasValue && !meeting.ActualEndDateTime.HasValue &&
                !meeting.CancelledOn.HasValue && !meeting.CancelledBy.HasValue && string.IsNullOrEmpty(meeting.CancellationReason) => ["end"],
            _ => []
        };
    }

    public static void RequireAction(MeetingOccurrence meeting, string action)
    {
        if (AllowedActions(meeting).Contains(action)) return;
        if (action == "start" && meeting.MeetingStatus?.StatusName == "Scheduled" && Pristine(meeting) && StartWindow(meeting) is { } window)
        {
            var zone = Zone(meeting);
            string Local(DateTime utc) => TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), zone).ToString("d MMM yyyy, h:mm tt", System.Globalization.CultureInfo.InvariantCulture);
            if (UtcNow() < window.OpensUtc)
                throw new RequestConflictException($"This meeting can be started from {Local(window.OpensUtc)} ({meeting.TimeZone}), 30 minutes before its scheduled start. To hold it earlier, reschedule it first.");
            if (UtcNow() > window.ClosesUtc)
                throw new RequestConflictException("The time for this meeting has passed without it being started. Reschedule it to a new time, or cancel it.");
        }
        throw new RequestConflictException($"Cannot {action} this meeting in its current state ({meeting.MeetingStatus?.StatusName ?? "unavailable"}). Refresh the meeting details.");
    }

    public static void RequireActive(MeetingOccurrence meeting)
    {
        RequireAction(meeting, "end");
        if (meeting.ActualStartDateTime > UtcNow()) throw new RequestConflictException("The recorded meeting start is in the future. Correct the record before updating attendance or ending the meeting.");
    }
}
