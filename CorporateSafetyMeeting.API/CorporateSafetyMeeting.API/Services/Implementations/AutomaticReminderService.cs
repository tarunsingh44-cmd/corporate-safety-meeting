using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// HTTP operations use the same locks as invitation publication and lifecycle mutations.
public sealed class AutomaticReminderService(ApplicationDbContext db, MeetingAccess access)
{
    internal static IQueryable<AutomaticReminderResponse> Rows(ApplicationDbContext db) => db.Database.SqlQuery<AutomaticReminderResponse>($"""
        SELECT r.*, r.xmin::text AS "Version", i."MeetingOccurrenceId", i."Revision"
        FROM "MeetingAutomaticReminder" r JOIN "MeetingInvitation" i ON i."Id"=r."InvitationId"
        """);

    internal Task<List<AutomaticReminderResponse>> Recent(long occurrenceId) => Rows(db)
        .Where(x => x.MeetingOccurrenceId == occurrenceId).OrderByDescending(x => x.Id).Take(20).ToListAsync();

    private async Task<Models.MeetingOccurrence> Lock(long occurrenceId)
    {
        await WriteLocks.Employees(db);
        var seriesId = await db.MeetingOccurrences.Where(x => x.MeetingOccurrenceId == occurrenceId)
            .Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync();
        if (seriesId is null) throw new MeetingAccessException(404);
        await MeetingSeriesLock.AcquireAsync(db, seriesId.Value);
        var meeting = await MeetingLifecycle.LockAsync(db, occurrenceId);
        await access.RequireOccurrence(occurrenceId, "manage");
        return meeting ?? throw new MeetingAccessException(404);
    }

    public async Task<AutomaticReminderResponse> Save(long occurrenceId, AutomaticReminderRequest request)
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        var meeting = await Lock(occurrenceId);
        var invitation = await db.Database.SqlQuery<ReminderInvitation>($"""
            SELECT "Id", "Snapshot"::text AS "SnapshotJson" FROM "MeetingInvitation"
            WHERE "MeetingOccurrenceId"={occurrenceId} ORDER BY "Revision" DESC LIMIT 1
            """).SingleOrDefaultAsync();
        if (invitation?.Id != request.InvitationId || !MeetingInvitationService.Scheduled(meeting))
            throw new RequestConflictException("Refresh and publish a current invitation for an unstarted Scheduled meeting first.");
        var snapshot = JsonSerializer.Deserialize<InvitationSnapshot>(invitation.SnapshotJson, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        if (!MeetingInvitationService.Matches(snapshot, meeting))
            throw new RequestConflictException("Meeting details changed. Publish a revised invitation before scheduling a reminder.");
        var due = snapshot.StartUtc.AddMinutes(-request.MinutesBefore);
        if (due <= DateTime.UtcNow)
            throw new RequestConflictException("That reminder time has already passed. Choose fewer minutes before the meeting, or reschedule it.");

        var before = await Rows(db).SingleOrDefaultAsync(x => x.InvitationId == invitation.Id);
        if (before?.Version != request.Version)
            throw new RequestConflictException("The reminder changed. Refresh invitations before saving.");
        if (before is not null && before.State is not ("Scheduled" or "Cancelled"))
            throw new RequestConflictException("This revision's automatic reminder has finished. Use a manual reminder if needed.");
        var now = MeetingLifecycle.UtcNow().ToString("O");
        if (before is null)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "MeetingAutomaticReminder" ("InvitationId","MinutesBefore","DueOn","State","ScheduledBy","CreatedOn","ModifiedOn","ModifiedBy")
                VALUES ({invitation.Id},{request.MinutesBefore},CAST({due.ToString("O")} AS timestamp without time zone),'Scheduled',
                    {access.EmployeeId},CAST({now} AS timestamp without time zone),CAST({now} AS timestamp without time zone),{access.EmployeeId})
                """);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE "MeetingAutomaticReminder" SET "MinutesBefore"={request.MinutesBefore},"DueOn"=CAST({due.ToString("O")} AS timestamp without time zone),
                    "State"='Scheduled',"ScheduledBy"={access.EmployeeId},"ModifiedBy"={access.EmployeeId},
                    "ModifiedOn"=CAST({now} AS timestamp without time zone),"FinishedOn"=NULL,"Result"=NULL
                WHERE "Id"={before.Id}
                """);
        var after = await Rows(db).SingleAsync(x => x.InvitationId == invitation.Id);
        await Audit(db, occurrenceId, after.Id, "ReminderScheduled", access.EmployeeId, before, after);
        await tx.CommitAsync();
        return after;
    }

    public async Task<AutomaticReminderResponse> Cancel(long occurrenceId, long id, CancelAutomaticReminderRequest request)
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        await Lock(occurrenceId);
        var before = await Rows(db).SingleOrDefaultAsync(x => x.Id == id && x.MeetingOccurrenceId == occurrenceId)
            ?? throw new MeetingAccessException(404);
        if (before.Version != request.Version || before.State != "Scheduled")
            throw new RequestConflictException("The reminder changed or already finished. Refresh invitations.");
        await Finish(db, id, "Cancelled", 0, "Cancelled by a meeting manager.", access.EmployeeId);
        var after = await Rows(db).SingleAsync(x => x.Id == id);
        await Audit(db, occurrenceId, id, "ReminderCancelled", access.EmployeeId, before, after);
        await tx.CommitAsync();
        return after;
    }

    internal static Task<int> Finish(ApplicationDbContext db, long id, string state, int count, string result, int actor) =>
        db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "MeetingAutomaticReminder" SET "State"={state},"DeliveredCount"={count},"Result"={result},
                "FinishedOn"=timezone('UTC',clock_timestamp()),"ModifiedOn"=timezone('UTC',clock_timestamp()),"ModifiedBy"={actor}
            WHERE "Id"={id}
            """);

    internal static Task<int> Audit(ApplicationDbContext db, long occurrenceId, long id, string action, int actor, object? before, object after) =>
        db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId","EntityName","EntityId","ActionType","OldValue","NewValue","ChangedBy","ChangedOn")
            VALUES ({occurrenceId},'MeetingAutomaticReminder',{id},{action},CAST({JsonSerializer.Serialize(before)} AS jsonb),
                CAST({JsonSerializer.Serialize(after)} AS jsonb),{actor},timezone('UTC',clock_timestamp()))
            """);

    internal sealed class ReminderInvitation {
        public long Id { get; set; }
        public string SnapshotJson { get; set; } = "";
    }
}
