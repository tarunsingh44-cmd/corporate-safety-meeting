using System.Data;
using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class MeetingMinutesService(ApplicationDbContext db, MeetingAccess access) : IMeetingMinutesService
{
    private IQueryable<MeetingMinutesResponse> Read() => db.Database.SqlQuery<MeetingMinutesResponse>($"""
        SELECT m.*, m.xmin::text AS "Version", p."EmployeeName" AS "PreparedByName", a."EmployeeName" AS "ApprovedByName"
        FROM "MeetingMinutes" m LEFT JOIN "Employees" p ON p."EmployeeId" = m."PreparedBy"
        LEFT JOIN "Employees" a ON a."EmployeeId" = m."ApprovedBy"
        """);
    public Task<List<MeetingMinutesResponse>> GetAllAsync() => Read().Where(x => access.ManagedOccurrences().Contains(x.MeetingOccurrenceId))
        .OrderByDescending(x => x.MeetingMinutesId).ToListAsync();
    private async Task<MeetingOccurrence> Meeting(long id) => await db.MeetingOccurrences.AsNoTracking().Include(x => x.MeetingStatus).Include(x => x.MeetingSeries)
        .SingleOrDefaultAsync(x => x.MeetingOccurrenceId == id) ?? throw new MeetingAccessException(404);
    private static bool Started(MeetingOccurrence m) => m.MeetingStatus?.IsDeleted == 'N' && m.ActualStartDateTime.HasValue &&
        m.ActualStartDateTime <= MeetingLifecycle.UtcNow() && !m.CancelledBy.HasValue && !m.CancelledOn.HasValue && string.IsNullOrEmpty(m.CancellationReason);
    private static bool Completed(MeetingOccurrence m) => Started(m) && m.MeetingStatus!.StatusName == "Completed" &&
        m.ActualEndDateTime.HasValue && m.ActualEndDateTime >= m.ActualStartDateTime && m.ActualEndDateTime <= MeetingLifecycle.UtcNow();
    private static bool CanDraft(MeetingOccurrence m) => Completed(m) || Started(m) && m.MeetingStatus!.StatusName == "Active" && !m.ActualEndDateTime.HasValue;
    private static bool Locked(MinutesSnapshot? m) => m is not null && (m.IsFinal == 'Y' || m.ApprovedBy.HasValue || m.ApprovedOn.HasValue);
    private static bool Published(MeetingMinutesResponse m, MeetingOccurrence meeting) => m.IsFinal == 'Y' && m.ApprovedBy.HasValue && m.ApprovedOn.HasValue &&
        meeting.MeetingStatus?.IsDeleted == 'N' && meeting.MeetingStatus.StatusName is "Completed" or "Closed";
    private static bool Ready(MinutesSnapshot m) => !string.IsNullOrWhiteSpace(m.Summary) && !string.IsNullOrWhiteSpace(m.Decision);

    public async Task<MeetingMinutesResponse?> GetByIdAsync(long id)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
        var row = await Read().SingleOrDefaultAsync(x => x.MeetingMinutesId == id); if (row is null) return null;
        await access.RequireOccurrence(row.MeetingOccurrenceId);
        var manager = await access.ManagedOccurrences().ContainsAsync(row.MeetingOccurrenceId);
        if (!manager && !Published(row, await Meeting(row.MeetingOccurrenceId))) return null;
        await transaction.CommitAsync(); return row;
    }
    public async Task<MeetingMinutesPage> GetOccurrenceAsync(long id)
    {
        await using var transaction = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead) : null;
        await access.RequireOccurrence(id); var meeting = await Meeting(id);
        var manager = await access.ManagedOccurrences().ContainsAsync(id);
        var row = await Read().SingleOrDefaultAsync(x => x.MeetingOccurrenceId == id);
        var published = row is not null && Published(row, meeting);
        var edit = manager && CanDraft(meeting) && !Locked(row);
        var finalize = manager && Completed(meeting) && row is not null && !Locked(row) && Ready(row);
        var reopen = access.IsAdministrator && Completed(meeting) && Locked(row);
        var message = !manager ? published ? "Approved minutes are available for review." : "Finalized minutes are not available yet. Drafts and reopened records are visible only to the organizer and administrators." :
            Locked(row) ? "This record is locked. An administrator can reopen it with a reason after the meeting is completed. Previous versions remain in history." :
            !CanDraft(meeting) ? "Draft minutes can be prepared only for a valid Active or Completed meeting. This record is read-only." :
            !Completed(meeting) ? "Save notes during the meeting. Approval and finalization become available after the host ends it." :
            row is null || !Ready(row) ? "Save a summary and decisions before approving and finalizing. If no decisions were made, record that explicitly." :
            "Review the saved draft, then approve and finalize to share it with assigned attendees.";
        if (transaction is not null) await transaction.CommitAsync();
        return new(id, meeting.MeetingCode, meeting.MeetingSeries!.Title, meeting.MeetingStatus!.StatusName,
            manager, edit, finalize, reopen, message, manager || published ? row : null);
    }
    private async Task<MeetingOccurrence> LockMeeting(long id)
    {
        var meeting = await MeetingLifecycle.LockAsync(db, id);
        await access.RequireOccurrence(id, "manage");
        return meeting ?? throw new MeetingAccessException(404);
    }
    private async Task<(MeetingMinutes Item, MeetingOccurrence Meeting)?> LockItem(long id, string version)
    {
        var occurrenceId = await db.MeetingMinutes.AsNoTracking().Where(x => x.MeetingMinutesId == id).Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync();
        if (!occurrenceId.HasValue) return null;
        var meeting = await LockMeeting(occurrenceId.Value);
        var item = (await db.MeetingMinutes.FromSqlInterpolated($"""SELECT * FROM "MeetingMinutes" WHERE "MeetingMinutesId" = {id} FOR UPDATE""").ToListAsync()).SingleOrDefault();
        if (item is null) return null;
        var saved = await Read().SingleAsync(x => x.MeetingMinutesId == id);
        if (item.MeetingOccurrenceId != occurrenceId || saved.Version != version)
            throw new RequestConflictException("These minutes changed since you opened them. Refresh before trying again.");
        return (item, meeting);
    }
    private static void RequireDraft(MeetingOccurrence meeting, MeetingMinutes? item = null)
    {
        if (!CanDraft(meeting)) throw new RequestConflictException("Minutes cannot be edited in this meeting state. Refresh the meeting; a valid Active or Completed meeting is required.");
        if (item is not null && (item.IsFinal == 'Y' || item.ApprovedBy.HasValue || item.ApprovedOn.HasValue))
            throw new RequestConflictException("Finalized or approved minutes are locked. An administrator must reopen them before editing.");
    }
    private static string? Optional(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static void Apply(MeetingMinutes item, CreateMeetingMinutesRequest request)
    {
        if (request.ApprovedBy.HasValue || request.IsFinal != 'N') throw new RequestValidationException("Save a draft first. Approval requires the separate Approve and finalize operation.");
        item.Summary = Optional(request.Summary); item.Discussion = Optional(request.Discussion);
        item.Decision = Optional(request.Decision); item.Conclusion = Optional(request.Conclusion);
        if (new[] { item.Summary, item.Discussion, item.Decision, item.Conclusion }.All(x => x is null))
            throw new RequestValidationException("Enter some minutes before saving the draft.");
    }
    private static void Advance(MeetingMinutes item)
    {
        if (item.VersionNo == int.MaxValue) throw new RequestConflictException("This document has reached its revision limit.");
        item.VersionNo = Math.Max(0, item.VersionNo ?? 0) + 1;
    }
    public async Task<MeetingMinutesResponse> CreateAsync(CreateMeetingMinutesRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(); var meeting = await LockMeeting(request.MeetingOccurrenceId); RequireDraft(meeting);
        if (await db.MeetingMinutes.AnyAsync(x => x.MeetingOccurrenceId == request.MeetingOccurrenceId))
            throw new RequestConflictException("Minutes already exist for this meeting. Refresh and edit the current draft.");
        var now = MeetingLifecycle.UtcNow();
        var item = new MeetingMinutes { MeetingOccurrenceId = request.MeetingOccurrenceId, PreparedBy = access.EmployeeId, PreparedOn = now,
            CreatedOn = now, VersionNo = 1, IsFinal = 'N' };
        Apply(item, request); db.MeetingMinutes.Add(item); await db.SaveChangesAsync(); await Audit(item, null, "MinutesDraftCreated");
        var response = await Read().SingleAsync(x => x.MeetingMinutesId == item.MeetingMinutesId); await transaction.CommitAsync(); return response;
    }
    public async Task<MeetingMinutesResponse?> UpdateAsync(long id, UpdateMeetingMinutesRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(); var locked = await LockItem(id, request.Version); if (locked is null) return null;
        var (item, meeting) = locked.Value; RequireDraft(meeting, item);
        if (item.MeetingOccurrenceId != request.MeetingOccurrenceId) throw new RequestValidationException("The meeting linked to these minutes cannot be changed.");
        var before = Snapshot(item); Apply(item, request); Advance(item); item.PreparedBy = access.EmployeeId; item.PreparedOn = MeetingLifecycle.UtcNow();
        await db.SaveChangesAsync(); await Audit(item, before, "MinutesDraftUpdated");
        var result = await Read().SingleAsync(x => x.MeetingMinutesId == id); await transaction.CommitAsync(); return result;
    }
    public async Task<MeetingMinutesResponse?> FinalizeAsync(long id, MinutesVersionRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(); var locked = await LockItem(id, request.Version); if (locked is null) return null;
        var (item, meeting) = locked.Value; RequireDraft(meeting, item);
        if (!Completed(meeting)) throw new RequestConflictException("End the meeting before approving and finalizing its minutes.");
        if (string.IsNullOrWhiteSpace(item.Summary) || string.IsNullOrWhiteSpace(item.Decision))
            throw new RequestValidationException("A summary and decisions are required before finalization. Record explicitly if no decisions were made.");
        var before = Snapshot(item); Advance(item); item.IsFinal = 'Y'; item.ApprovedBy = access.EmployeeId; item.ApprovedOn = MeetingLifecycle.UtcNow();
        await db.SaveChangesAsync(); await Audit(item, before, "MinutesFinalized");
        await WorkNotices.MinutesApproved(db, item.MeetingOccurrenceId, item.MeetingMinutesId, item.ApprovedOn.Value, access.EmployeeId);
        var result = await Read().SingleAsync(x => x.MeetingMinutesId == id); await transaction.CommitAsync(); return result;
    }
    public async Task<MeetingMinutesResponse?> ReopenAsync(long id, ReopenMeetingMinutesRequest request)
    {
        if (!access.IsAdministrator) throw new MeetingAccessException(403);
        await using var transaction = await db.Database.BeginTransactionAsync(); var locked = await LockItem(id, request.Version); if (locked is null) return null;
        var (item, meeting) = locked.Value;
        if (!Completed(meeting) || item.IsFinal != 'Y' && !item.ApprovedBy.HasValue && !item.ApprovedOn.HasValue)
            throw new RequestConflictException("Only locked minutes of a valid Completed meeting can be reopened.");
        var before = Snapshot(item); Advance(item); item.IsFinal = 'N'; item.ApprovedBy = null; item.ApprovedOn = null;
        await db.SaveChangesAsync(); await Audit(item, before, "MinutesReopened", request.Reason);
        var result = await Read().SingleAsync(x => x.MeetingMinutesId == id); await transaction.CommitAsync(); return result;
    }
    public async Task RejectDeleteAsync(long id)
    {
        var occurrence = await db.MeetingMinutes.AsNoTracking().Where(x => x.MeetingMinutesId == id).Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync();
        if (!occurrence.HasValue) return;
        await access.RequireOccurrence(occurrence.Value, "manage");
        throw new RequestConflictException("Minutes are retained as meeting records and cannot be deleted. Edit a draft or ask an administrator to reopen finalized minutes.");
    }
    private static string Snapshot(MeetingMinutes item) => JsonSerializer.Serialize(new MinutesSnapshot {
        MeetingMinutesId = item.MeetingMinutesId, MeetingOccurrenceId = item.MeetingOccurrenceId, Summary = item.Summary,
        Discussion = item.Discussion, Decision = item.Decision, Conclusion = item.Conclusion, PreparedBy = item.PreparedBy,
        PreparedOn = item.PreparedOn, ApprovedBy = item.ApprovedBy, ApprovedOn = item.ApprovedOn, VersionNo = item.VersionNo,
        IsFinal = item.IsFinal, CreatedOn = item.CreatedOn });
    private Task Audit(MeetingMinutes item, string? before, string action, string? reason = null)
    {
        var after = Snapshot(item); var clock = MeetingLifecycle.UtcNow().ToString("O");
        return db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId", "EntityName", "EntityId", "ActionType", "OldValue", "NewValue", "ChangedBy", "ChangedOn", "Remarks")
            VALUES ({item.MeetingOccurrenceId}, 'MeetingMinutes', {item.MeetingMinutesId}, {action}, CAST({before} AS jsonb), CAST({after} AS jsonb),
                {access.EmployeeId}, CAST({clock} AS timestamp without time zone), {reason})
            """);
    }
    private IQueryable<MinutesHistoryRow> Events() => db.Database.SqlQuery<MinutesHistoryRow>($"""
        SELECT a."MeetingAuditLogId" AS "AuditId", a."MeetingOccurrenceId", a."ActionType",
            COALESCE(e."EmployeeName", 'Unknown employee') AS "ChangedByName", a."ChangedOn", a."Remarks",
            (a."NewValue"->>'VersionNo')::integer AS "RevisionNo"
        FROM "MeetingAuditLog" a LEFT JOIN "Employees" e ON e."EmployeeId" = a."ChangedBy"
        WHERE a."EntityName" = 'MeetingMinutes'
        """);
    private static MinutesHistoryEntry Entry(MinutesHistoryRow row) => new(row.AuditId, row.ActionType, row.ChangedByName, row.ChangedOn, row.Remarks, row.RevisionNo);
    public async Task<MinutesHistoryPage> HistoryAsync(long occurrenceId, long? beforeId)
    {
        await access.RequireOccurrence(occurrenceId, "manage");
        if (!await db.MeetingOccurrences.AnyAsync(x => x.MeetingOccurrenceId == occurrenceId)) throw new MeetingAccessException(404);
        var rows = await Events().Where(x => x.MeetingOccurrenceId == occurrenceId && (!beforeId.HasValue || x.AuditId < beforeId.Value))
            .OrderByDescending(x => x.AuditId).Take(21).ToListAsync();
        var result = rows.Take(20).Select(Entry).ToList();
        return new(result, rows.Count > 20 ? result.Last().AuditId : null);
    }
    public async Task<MinutesHistoryDetail?> RevisionAsync(long auditId)
    {
        var row = await Events().SingleOrDefaultAsync(x => x.AuditId == auditId); if (row is null) return null;
        await access.RequireOccurrence(row.MeetingOccurrenceId, "manage");
        var data = await db.Database.SqlQuery<MinutesHistoryJson>($"""
            SELECT "OldValue"::text AS "Before", "NewValue"::text AS "After" FROM "MeetingAuditLog"
            WHERE "MeetingAuditLogId" = {auditId} AND "EntityName" = 'MeetingMinutes'
            """).SingleAsync();
        return new(Entry(row), data.Before is null ? null : JsonSerializer.Deserialize<MinutesSnapshot>(data.Before),
            data.After is null ? null : JsonSerializer.Deserialize<MinutesSnapshot>(data.After));
    }
}
public sealed class MinutesHistoryRow
{
    public long AuditId { get; set; }
    public long MeetingOccurrenceId { get; set; }
    public string ActionType { get; set; } = "";
    public string ChangedByName { get; set; } = "";
    public DateTime? ChangedOn { get; set; }
    public string? Remarks { get; set; }
    public int? RevisionNo { get; set; }
}
public sealed class MinutesHistoryJson
{
    public string? Before { get; set; }
    public string? After { get; set; }
}
