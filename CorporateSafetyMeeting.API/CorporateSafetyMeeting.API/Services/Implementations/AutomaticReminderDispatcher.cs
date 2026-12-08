using CorporateSafetyMeeting.API.Common;
using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Responses;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// No HTTP identity is impersonated: the stored manager's authority is rechecked at delivery.
public sealed class AutomaticReminderDispatcher(ApplicationDbContext db)
{
    public async Task Deliver(long id, CancellationToken cancellationToken)
    {
        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
        await WriteLocks.Employees(db);
        var job = await AutomaticReminderService.Rows(db).SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (job is null || job.State != "Scheduled" || job.DueOn > DateTime.UtcNow) return;
        var seriesId = await db.MeetingOccurrences.Where(x => x.MeetingOccurrenceId == job.MeetingOccurrenceId)
            .Select(x => x.MeetingSeriesId).SingleAsync(cancellationToken);
        await MeetingSeriesLock.AcquireAsync(db, seriesId);
        var meeting = (await MeetingLifecycle.LockAsync(db, job.MeetingOccurrenceId))!;
        var invitation = await db.Database.SqlQuery<AutomaticReminderService.ReminderInvitation>($"""
            SELECT "Id", "Snapshot"::text AS "SnapshotJson" FROM "MeetingInvitation"
            WHERE "MeetingOccurrenceId"={job.MeetingOccurrenceId} ORDER BY "Revision" DESC LIMIT 1
            """).SingleAsync(cancellationToken);
        var snapshot = JsonSerializer.Deserialize<InvitationSnapshot>(invitation.SnapshotJson, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var authorized = await db.Database.SqlQuery<int>($"""
            SELECT 1 AS "Value" FROM "AppAccount" a JOIN "Employees" e ON e."EmployeeId"=a."EmployeeId"
            WHERE a."EmployeeId"={job.ScheduledBy} AND a."Enabled" AND e."IsDeleted"='N'
                AND (a."Role"='Administrator' OR (a."Role"='Organizer' AND e."EmployeeId"={meeting.MeetingSeries!.CreatedBy}))
            """).AnyAsync(cancellationToken);

        string? reason = !authorized ? "The scheduling manager no longer has active management access." :
            invitation.Id != job.InvitationId ? "A newer invitation revision replaced this reminder." :
            !MeetingInvitationService.Scheduled(meeting) ? "The meeting is no longer an unstarted Scheduled meeting in an active series." :
            !MeetingInvitationService.Matches(snapshot, meeting) ? "Meeting details changed. Publish and schedule the revised invitation." :
            snapshot.StartUtc <= DateTime.UtcNow ? "The scheduled meeting start has passed; no late reminder was delivered." : null;
        var count = 0;
        if (reason is null)
        {
            // Occurrence and employee locks serialize roster, RSVP and account changes.
            // The unique key is a final duplicate-delivery safeguard across worker instances.
            var messageKey = "AutomaticReminder:" + job.Id;
            count = await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "MeetingNotification" ("RecipientId","Kind","MessageKey","Note","CreatedBy","CreatedOn")
                SELECT d."Id",'Reminder',{messageKey},'Automatic reminder scheduled by a meeting manager.',
                    {job.ScheduledBy},timezone('UTC',clock_timestamp())
                FROM "MeetingInvitationRecipient" d
                JOIN "MeetingParticipant" p ON p."MeetingParticipantId"=d."MeetingParticipantId"
                JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId"=p."ParticipantRoleId"
                JOIN "Employees" e ON e."EmployeeId"=p."EmployeeId"
                JOIN "AppAccount" a ON a."EmployeeId"=e."EmployeeId"
                WHERE d."MeetingInvitationId"={job.InvitationId} AND d."Response"<>'Declined'
                    AND p."IsDeleted"='N' AND r."IsDeleted"='N' AND e."IsDeleted"='N' AND a."Enabled"
                ON CONFLICT ("RecipientId","MessageKey") DO NOTHING
                """, cancellationToken);
            reason = count > 0 ? "Automatic reminder published to app inboxes." : "No eligible recipients remained; no reminder was delivered.";
        }
        var state = count > 0 ? "Delivered" : "Skipped";
        await AutomaticReminderService.Finish(db, id, state, count, reason, job.ScheduledBy);
        var after = await AutomaticReminderService.Rows(db).SingleAsync(x => x.Id == id, cancellationToken);
        await AutomaticReminderService.Audit(db, job.MeetingOccurrenceId, id, "Reminder" + state, job.ScheduledBy, job, after);
        await tx.CommitAsync(cancellationToken);
    }
}
