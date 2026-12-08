using System.Globalization;
using CorporateSafetyMeeting.API.Data;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// Writes personal work notices (Database/019-work-notices.sql). Each insert queues an email through the outbox trigger.
// Notices are idempotent per employee and MessageKey, so retries and repeated worker passes never duplicate them.
internal static class WorkNotices
{
    private static string Clock() => MeetingLifecycle.UtcNow().ToString("O", CultureInfo.InvariantCulture);
    private static string? Short(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim().Length <= 500 ? text.Trim() : text.Trim()[..497] + "...";

    // An action item was given to someone other than the person assigning it. Call inside the action transaction.
    public static Task ActionAssigned(ApplicationDbContext db, long occurrenceId, long itemId, int assignee, int actor, string description)
    {
        if (assignee == actor) return Task.CompletedTask;
        var key = $"ActionAssigned:{itemId}:{assignee}:{MeetingLifecycle.UtcNow().Ticks}";
        return db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "WorkNotice" ("EmployeeId","Kind","MeetingOccurrenceId","MeetingActionItemId","MessageKey","Note","CreatedBy","CreatedOn")
            SELECT {assignee},'ActionAssigned',{occurrenceId},{itemId},{key},{Short(description)},{actor},CAST({Clock()} AS timestamp without time zone)
            FROM "Employees" WHERE "EmployeeId"={assignee} AND "IsDeleted"='N'
            ON CONFLICT ("EmployeeId","MessageKey") DO NOTHING
            """);
    }

    // Approved minutes: tell everyone still on the meeting, except the approver. Call inside the minutes transaction.
    public static Task MinutesApproved(ApplicationDbContext db, long occurrenceId, long minutesId, DateTime approvedOn, int actor)
    {
        var key = $"MinutesApproved:{minutesId}:{approvedOn.Ticks}";
        return db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "WorkNotice" ("EmployeeId","Kind","MeetingOccurrenceId","MessageKey","CreatedBy","CreatedOn")
            SELECT DISTINCT p."EmployeeId",'MinutesApproved',{occurrenceId},{key},{actor},CAST({Clock()} AS timestamp without time zone)
            FROM "MeetingParticipant" p
            JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId"=p."ParticipantRoleId"
            JOIN "Employees" e ON e."EmployeeId"=p."EmployeeId"
            WHERE p."MeetingOccurrenceId"={occurrenceId} AND p."IsDeleted"='N' AND r."IsDeleted"='N' AND e."IsDeleted"='N' AND p."EmployeeId"<>{actor}
            ON CONFLICT ("EmployeeId","MessageKey") DO NOTHING
            """);
    }

    // Open or in-progress action items past their due date, counted in the meeting's own time zone.
    // One notice per item and due date: moving the due date and missing it again notifies again.
    public static Task<int> RaiseOverdue(ApplicationDbContext db, CancellationToken cancellation) => db.Database.ExecuteSqlInterpolatedAsync($"""
        INSERT INTO "WorkNotice" ("EmployeeId","Kind","MeetingOccurrenceId","MeetingActionItemId","MessageKey","Note","CreatedOn")
        SELECT a."AssignedToEmployeeId",'ActionOverdue',a."MeetingOccurrenceId",a."MeetingActionItemId",
               'ActionOverdue:'||a."MeetingActionItemId"||':'||a."TargetDate", left(a."ActionDescription",500), timezone('UTC',now())
        FROM "MeetingActionItem" a
        JOIN "ActionItemStatusMaster" s ON s."ActionItemStatusId"=a."ActionItemStatusId"
        JOIN "MeetingOccurrence" o ON o."MeetingOccurrenceId"=a."MeetingOccurrenceId"
        JOIN "Employees" e ON e."EmployeeId"=a."AssignedToEmployeeId"
        WHERE a."IsDeleted"='N' AND a."ClosedOn" IS NULL AND s."StatusName" IN ('Open','In Progress') AND e."IsDeleted"='N'
          AND a."TargetDate" IS NOT NULL AND a."TargetDate" < (timezone(o."TimeZone", now()))::date
        ON CONFLICT ("EmployeeId","MessageKey") DO NOTHING
        """, cancellation);
}
