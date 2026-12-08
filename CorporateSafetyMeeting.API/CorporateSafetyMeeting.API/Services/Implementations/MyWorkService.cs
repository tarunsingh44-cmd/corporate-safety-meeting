using System.Globalization;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// The signed-in employee's own work: action items assigned to them and their personal notices.
public sealed class MyWorkService(ApplicationDbContext db, MeetingAccess access, IMeetingActionItemService actions)
{
    public async Task<MyWorkPage> PageAsync()
    {
        var items = await actions.MineAsync();
        var notices = await Notices(null);
        return new MyWorkPage(DateOnly.FromDateTime(DateTime.UtcNow), items, notices.Items, notices.NextBeforeId, await UnreadAsync());
    }

    public async Task<NoticePage> Notices(long? beforeId)
    {
        var me = access.EmployeeId; var any = !beforeId.HasValue; var before = beforeId ?? 0;
        var rows = await db.Database.SqlQuery<WorkNoticeRow>($"""
            SELECT n."Id", n."Kind", n."Note", n."CreatedOn", n."ReadOn", n."MeetingOccurrenceId", n."MeetingActionItemId",
                   o."MeetingCode", s."Title" AS "MeetingTitle", o."ScheduledStartDateTime" AS "MeetingStart", a."TargetDate",
                   c."EmployeeName" AS "FromName"
            FROM "WorkNotice" n
            JOIN "MeetingOccurrence" o ON o."MeetingOccurrenceId" = n."MeetingOccurrenceId"
            JOIN "MeetingSeries" s ON s."MeetingSeriesId" = o."MeetingSeriesId"
            LEFT JOIN "MeetingActionItem" a ON a."MeetingActionItemId" = n."MeetingActionItemId"
            LEFT JOIN "Employees" c ON c."EmployeeId" = n."CreatedBy"
            WHERE n."EmployeeId" = {me} AND ({any} OR n."Id" < {before})
            ORDER BY n."Id" DESC LIMIT 31
            """).ToListAsync();
        return new NoticePage(rows.Take(30).ToList(), rows.Count > 30 ? rows[29].Id : null);
    }

    public Task<int> UnreadAsync() => db.Database.SqlQuery<int>($"""
        SELECT count(*)::int AS "Value" FROM "WorkNotice" WHERE "EmployeeId" = {access.EmployeeId} AND "ReadOn" IS NULL
        """).SingleAsync();

    // Marks one notice, or all of them when id is null, as read. Only the recipient's own notices change.
    public async Task<int> MarkReadAsync(long? id)
    {
        var all = !id.HasValue; var only = id ?? 0; var now = MeetingLifecycle.UtcNow().ToString("O", CultureInfo.InvariantCulture);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "WorkNotice" SET "ReadOn" = CAST({now} AS timestamp without time zone)
            WHERE "EmployeeId" = {access.EmployeeId} AND "ReadOn" IS NULL AND ({all} OR "Id" = {only})
            """);
    }

    public async Task<WorkCounts> CountsAsync()
    {
        var me = access.EmployeeId;
        var row = await db.Database.SqlQuery<WorkCounts>($"""
            SELECT
              (SELECT count(*)::int FROM "MeetingActionItem" a JOIN "ActionItemStatusMaster" s ON s."ActionItemStatusId" = a."ActionItemStatusId"
               JOIN "MeetingOccurrence" o ON o."MeetingOccurrenceId" = a."MeetingOccurrenceId"
               WHERE a."AssignedToEmployeeId" = {me} AND a."IsDeleted" = 'N' AND a."ClosedOn" IS NULL AND s."StatusName" IN ('Open','In Progress')) AS "OpenActions",
              (SELECT count(*)::int FROM "MeetingActionItem" a JOIN "ActionItemStatusMaster" s ON s."ActionItemStatusId" = a."ActionItemStatusId"
               WHERE a."AssignedToEmployeeId" = {me} AND a."IsDeleted" = 'N' AND a."ClosedOn" IS NULL AND s."StatusName" IN ('Open','In Progress')
                 AND a."TargetDate" < (timezone('UTC', now()))::date) AS "OverdueActions",
              (SELECT count(*)::int FROM "WorkNotice" WHERE "EmployeeId" = {me} AND "ReadOn" IS NULL) AS "UnreadNotices",
              (SELECT count(*)::int FROM "MeetingNotification" n JOIN "MeetingInvitationRecipient" d ON d."Id" = n."RecipientId"
               JOIN "MeetingParticipant" p ON p."MeetingParticipantId" = d."MeetingParticipantId"
               JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = p."ParticipantRoleId"
               WHERE p."EmployeeId" = {me} AND p."IsDeleted" = 'N' AND r."IsDeleted" = 'N' AND n."ReadOn" IS NULL) AS "UnreadInbox"
            """).SingleAsync();
        return row;
    }
}

public sealed class WorkNoticeRow
{
    public long Id { get; set; }
    public string Kind { get; set; } = "";
    public string? Note { get; set; }
    public DateTime CreatedOn { get; set; }
    public DateTime? ReadOn { get; set; }
    public long MeetingOccurrenceId { get; set; }
    public long? MeetingActionItemId { get; set; }
    public string MeetingCode { get; set; } = "";
    public string MeetingTitle { get; set; } = "";
    public DateTime MeetingStart { get; set; }
    public DateOnly? TargetDate { get; set; }
    public string? FromName { get; set; }
}
public sealed record NoticePage(List<WorkNoticeRow> Items, long? NextBeforeId);
public sealed record MyWorkPage(DateOnly AsOfDate, List<CorporateSafetyMeeting.API.DTOs.Responses.MyActionItem> Actions, List<WorkNoticeRow> Notices, long? NextBeforeId, int UnreadNotices);
public sealed class WorkCounts
{
    public int OpenActions { get; set; }
    public int OverdueActions { get; set; }
    public int UnreadNotices { get; set; }
    public int UnreadInbox { get; set; }
}
