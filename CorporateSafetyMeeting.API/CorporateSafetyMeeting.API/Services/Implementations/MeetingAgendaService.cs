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

public sealed class MeetingAgendaService(ApplicationDbContext db, MeetingAccess access) : IMeetingAgendaService
{
    private IQueryable<MeetingAgendaResponse> Read() => db.Database.SqlQuery<MeetingAgendaResponse>($"""
        SELECT a.*, a.xmin::text AS "Version", s."StatusName", COALESCE(s."IsDeleted" = 'N', false) AS "StatusActive",
               e."EmployeeName" AS "PresenterName", e."EmployeeCode" AS "PresenterCode",
               COALESCE(e."IsDeleted" = 'N', false) AS "PresenterActive"
        FROM "MeetingAgenda" a JOIN "AgendaStatusMaster" s ON s."AgendaStatusId" = a."AgendaStatusId"
        LEFT JOIN "Employees" e ON e."EmployeeId" = a."PresenterEmployeeId"
        """);
    public Task<List<MeetingAgendaResponse>> GetAllAsync() => Read().Where(x => x.IsDeleted == 'N' && access.ManagedOccurrences().Contains(x.MeetingOccurrenceId))
        .OrderBy(x => x.MeetingOccurrenceId).ThenBy(x => x.SequenceNo).ThenBy(x => x.MeetingAgendaId).ToListAsync();
    public async Task<MeetingAgendaResponse?> GetByIdAsync(long id)
    {
        var row = await Read().SingleOrDefaultAsync(x => x.MeetingAgendaId == id);
        if (row is null) return null;
        await access.RequireOccurrence(row.MeetingOccurrenceId);
        if (row.IsDeleted != 'N' && !await access.ManagedOccurrences().ContainsAsync(row.MeetingOccurrenceId)) return null;
        return row;
    }
    private static bool Planning(MeetingOccurrence meeting) => MeetingLifecycle.AllowedActions(meeting).Contains("reschedule");
    public async Task<MeetingAgendaPage> GetOccurrenceAsync(long id)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
        await access.RequireOccurrence(id);
        var meeting = await db.MeetingOccurrences.AsNoTracking().Include(x => x.MeetingStatus).Include(x => x.MeetingSeries)
            .SingleOrDefaultAsync(x => x.MeetingOccurrenceId == id) ?? throw new MeetingAccessException(404);
        var manager = await access.ManagedOccurrences().ContainsAsync(id);
        var pendingReady = await Pending().CountAsync() == 1;
        var canEdit = manager && Planning(meeting) && pendingReady;
        var reason = !Planning(meeting) ? "Agenda planning is read-only after Start. Discussion progress is recorded separately during an Active meeting." :
            !manager ? "You can read this agenda. The organizer or administrator manages the plan." :
            !pendingReady ? "An administrator must configure exactly one active Pending agenda status before planning." : null;
        var items = await Read().Where(x => x.MeetingOccurrenceId == id && (manager || x.IsDeleted == 'N'))
            .OrderBy(x => x.SequenceNo).ThenBy(x => x.MeetingAgendaId).ToListAsync();
        var presenters = canEdit ? await db.Database.SqlQuery<AgendaPresenter>($"""
            SELECT "EmployeeId", "EmployeeName", "EmployeeCode" FROM "Employees" WHERE "IsDeleted" = 'N'
            """).OrderBy(x => x.EmployeeName).ToListAsync() : [];
        var canLead = await access.CanLeadDiscussion(id);
        var active = DiscussionOpen(meeting);
        var statuses = await DiscussionStatuses();
        var canProgress = active && canLead && statuses.Count == DiscussionStatusNames.Length;
        var progressMessage = !active ? "Discussion progress is read-only until Start and after End. Ending a meeting preserves each topic's last status; it does not complete unfinished topics." :
            !canLead ? "The Host, Co Host, meeting owner or administrator records progress. Refresh agenda to see changes." :
            !canProgress ? "Configure exactly one active Pending, In Progress, Completed, Skipped and Deferred agenda status before recording progress." :
            "Track one topic in progress at a time. Skipping, deferring and reopening require a reason visible to attendees. Refresh agenda to see others' changes.";
        var progressing = items.Any(x => x.IsDeleted == 'N' && x.StatusName == "In Progress");
        var actions = items.ToDictionary(x => x.MeetingAgendaId, x => canProgress ? DiscussionActions(x, progressing) : new List<string>());
        await transaction.CommitAsync();
        return new(id, meeting.MeetingCode, meeting.MeetingSeries!.Title, meeting.MeetingStatus!.StatusName,
            canEdit, manager, reason, (meeting.ScheduledEndDateTime - meeting.ScheduledStartDateTime).TotalMinutes, items, presenters,
            canProgress, progressMessage, actions);
    }
    private IQueryable<int> Pending() => db.AgendaStatuses.Where(x => x.StatusName == "Pending" && x.IsDeleted == 'N').Select(x => x.AgendaStatusId);
    private async Task<int> PendingId()
    {
        var ids = await Pending().ToListAsync();
        if (ids.Count != 1) throw new RequestConflictException("Configure exactly one active Pending agenda status before planning.");
        return ids[0];
    }
    private async Task LockMeeting(long id)
    {
        var series = await db.MeetingOccurrences.AsNoTracking().Where(x => x.MeetingOccurrenceId == id).Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync();
        if (series is null) throw new MeetingAccessException(404);
        // Match planning/lifecycle lock order, including concurrent series deactivation and meeting start.
        await MeetingSeriesLock.AcquireAsync(db, series.Value);
        var meeting = await MeetingLifecycle.LockAsync(db, id);
        await access.RequireOccurrence(id, "manage");
        if (meeting is null) throw new MeetingAccessException(404);
        if (!Planning(meeting)) throw new RequestConflictException("This meeting no longer allows agenda planning. Refresh the agenda; started, completed, cancelled and inactive plans are read-only.");
    }
    private async Task<MeetingAgenda?> LockItem(long id, string version)
    {
        var occurrence = await db.MeetingAgendas.AsNoTracking().Where(x => x.MeetingAgendaId == id).Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync();
        if (occurrence is null) return null;
        await LockMeeting(occurrence.Value);
        var item = (await db.MeetingAgendas.FromSqlInterpolated($"""SELECT * FROM "MeetingAgenda" WHERE "MeetingAgendaId" = {id} FOR UPDATE""").ToListAsync()).SingleOrDefault();
        if (item is null) return null;
        var saved = await Read().SingleAsync(x => x.MeetingAgendaId == id);
        CheckVersion(saved.Version, version);
        if (item.MeetingOccurrenceId != occurrence || !saved.StatusActive || saved.StatusName != "Pending")
            throw new RequestConflictException("Only a Pending item can be changed during agenda planning. Refresh the agenda.");
        return item;
    }
    private static void CheckVersion(string actual, string requested)
    {
        if (actual != requested) throw new RequestConflictException("The agenda changed since you opened it. Refresh the agenda before trying again.");
    }
    private async Task Presenter(int? id)
    {
        if (id.HasValue && (await db.Database.SqlQuery<int>($"""SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId" = {id.Value} AND "IsDeleted" = 'N' FOR SHARE""").ToListAsync()).Count == 0)
            throw new RequestValidationException("Select an active presenter, or leave the presenter unassigned.");
    }
    private async Task Position(long occurrence, int sequence, long except = 0)
    {
        if (await db.MeetingAgendas.AnyAsync(x => x.MeetingOccurrenceId == occurrence && x.IsDeleted == 'N' && x.SequenceNo == sequence && x.MeetingAgendaId != except))
            throw new RequestConflictException("That agenda position is already in use. Choose a free position or use Move up / Move down.");
    }
    private async Task Capacity(long occurrence)
    {
        if (await db.MeetingAgendas.CountAsync(x => x.MeetingOccurrenceId == occurrence && x.IsDeleted == 'N') >= 500)
            throw new RequestConflictException("A meeting can have up to 500 active agenda items.");
    }
    private static string? Optional(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();
    private static void Apply(MeetingAgenda entity, CreateMeetingAgendaRequest request)
    {
        entity.SequenceNo = request.SequenceNo; entity.AgendaTitle = request.AgendaTitle;
        entity.AgendaDescription = Optional(request.AgendaDescription); entity.PresenterEmployeeId = request.PresenterEmployeeId;
        entity.EstimatedMinutes = request.EstimatedMinutes; entity.Remarks = Optional(request.Remarks);
    }
    public async Task<MeetingAgendaResponse> CreateAsync(CreateMeetingAgendaRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockMeeting(request.MeetingOccurrenceId);
        var status = await PendingId();
        if (request.AgendaStatusId != 0 && request.AgendaStatusId != status) throw new RequestValidationException("New agenda items must be Pending.");
        await Presenter(request.PresenterEmployeeId); await Position(request.MeetingOccurrenceId, request.SequenceNo); await Capacity(request.MeetingOccurrenceId);
        var item = new MeetingAgenda { MeetingOccurrenceId = request.MeetingOccurrenceId, AgendaStatusId = status, CreatedBy = access.EmployeeId, CreatedOn = MeetingLifecycle.UtcNow(), IsDeleted = 'N' };
        Apply(item, request); db.MeetingAgendas.Add(item); await db.SaveChangesAsync(); await Audit(item, null, "AgendaAdded");
        var response = await Read().SingleAsync(x => x.MeetingAgendaId == item.MeetingAgendaId); await transaction.CommitAsync(); return response;
    }
    public async Task<MeetingAgendaResponse?> UpdateAsync(long id, UpdateMeetingAgendaRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var item = await LockItem(id, request.Version); if (item is null) return null;
        if (item.IsDeleted != 'N') throw new RequestConflictException("Restore this item before editing it.");
        if (item.MeetingOccurrenceId != request.MeetingOccurrenceId) throw new RequestValidationException("An agenda item's meeting cannot be changed.");
        if (request.AgendaStatusId != 0 && request.AgendaStatusId != item.AgendaStatusId) throw new RequestValidationException("Discussion status cannot be changed in agenda planning.");
        if (request.PresenterEmployeeId != item.PresenterEmployeeId) await Presenter(request.PresenterEmployeeId);
        await Position(item.MeetingOccurrenceId, request.SequenceNo, id);
        var before = Snapshot(item); Apply(item, request); await Save(item, before, "AgendaUpdated");
        var result = await Read().SingleAsync(x => x.MeetingAgendaId == id); await transaction.CommitAsync(); return result;
    }
    public async Task<MeetingAgendaResponse?> RemoveAsync(long id, RemoveMeetingAgendaRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var item = await LockItem(id, request.Version); if (item is null) return null;
        if (item.IsDeleted != 'N') throw new RequestConflictException("This item is already removed. Refresh the agenda.");
        var before = Snapshot(item); item.IsDeleted = 'Y'; item.DeletedBy = access.EmployeeId; item.DeletedOn = MeetingLifecycle.UtcNow(); item.DeleteReason = request.Reason;
        await Save(item, before, "AgendaRemoved"); var result = await Read().SingleAsync(x => x.MeetingAgendaId == id); await transaction.CommitAsync(); return result;
    }
    public async Task<MeetingAgendaResponse?> RestoreAsync(long id, AgendaVersionRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var item = await LockItem(id, request.Version); if (item is null) return null;
        if (item.IsDeleted != 'Y') throw new RequestConflictException("This item is already active. Refresh the agenda.");
        await Presenter(item.PresenterEmployeeId); await Capacity(item.MeetingOccurrenceId);
        var before = Snapshot(item);
        // Restore identity and references; if the old position was reused, append to the current plan.
        var positions = await db.MeetingAgendas.Where(x => x.MeetingOccurrenceId == item.MeetingOccurrenceId && x.IsDeleted == 'N').Select(x => x.SequenceNo).ToListAsync();
        if (item.SequenceNo < 1 || item.SequenceNo > 1_000_000 || positions.Contains(item.SequenceNo)) item.SequenceNo = FreePosition(positions);
        item.IsDeleted = 'N'; await Save(item, before, "AgendaRestored");
        var result = await Read().SingleAsync(x => x.MeetingAgendaId == id); await transaction.CommitAsync(); return result;
    }
    private static int FreePosition(List<int> positions)
    {
        var last = positions.Count == 0 ? 0 : positions.Max();
        if (last < 1_000_000) return Math.Max(1, last + 1);
        var used = positions.ToHashSet();
        return Enumerable.Range(1, 1_000_000).First(n => !used.Contains(n));
    }
    public async Task ReorderAsync(long occurrenceId, ReorderMeetingAgendaRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(); await LockMeeting(occurrenceId);
        var rows = await Read().Where(x => x.MeetingOccurrenceId == occurrenceId && x.IsDeleted == 'N').ToListAsync();
        if (rows.Count != request.Items.Count || request.Items.Select(x => x.MeetingAgendaId).Distinct().Count() != rows.Count ||
            !rows.Select(x => x.MeetingAgendaId).ToHashSet().SetEquals(request.Items.Select(x => x.MeetingAgendaId)))
            throw new RequestConflictException("The agenda item list changed. Refresh the agenda before reordering.");
        foreach (var row in rows)
        {
            CheckVersion(row.Version, request.Items.Single(x => x.MeetingAgendaId == row.MeetingAgendaId).Version);
            if (!row.StatusActive || row.StatusName != "Pending") throw new RequestConflictException("Only Pending agenda items can be reordered.");
        }
        var entities = await db.MeetingAgendas.Where(x => x.MeetingOccurrenceId == occurrenceId && x.IsDeleted == 'N').ToDictionaryAsync(x => x.MeetingAgendaId);
        for (var i = 0; i < request.Items.Count; i++)
        {
            var item = entities[request.Items[i].MeetingAgendaId]; if (item.SequenceNo == i + 1) continue;
            var before = Snapshot(item); item.SequenceNo = i + 1; await Save(item, before, "AgendaReordered");
        }
        await transaction.CommitAsync();
    }
    private async Task Save(MeetingAgenda item, string before, string action)
    {
        item.ModifiedBy = access.EmployeeId; item.ModifiedOn = MeetingLifecycle.UtcNow(); await db.SaveChangesAsync(); await Audit(item, before, action);
    }
    private static readonly string[] DiscussionStatusNames = ["Pending", "In Progress", "Completed", "Skipped", "Deferred"];
    private static bool DiscussionOpen(MeetingOccurrence meeting) => MeetingLifecycle.AllowedActions(meeting).Contains("end") && meeting.ActualStartDateTime <= MeetingLifecycle.UtcNow();
    private async Task<Dictionary<string,int>> DiscussionStatuses()
    {
        var rows = await db.AgendaStatuses.AsNoTracking().Where(x => x.IsDeleted == 'N' && DiscussionStatusNames.Contains(x.StatusName)).ToListAsync();
        return rows.GroupBy(x => x.StatusName).Where(x => x.Count() == 1).ToDictionary(x => x.Key, x => x.Single().AgendaStatusId);
    }
    private static List<string> DiscussionActions(MeetingAgendaResponse item, bool progressing)
    {
        if (item.IsDeleted != 'N' || !item.StatusActive) return [];
        return item.StatusName switch {
            "Pending" => progressing ? ["skip", "defer"] : ["start", "skip", "defer"],
            "In Progress" => ["complete", "skip", "defer"],
            "Completed" or "Skipped" or "Deferred" => ["reopen"],
            _ => []
        };
    }
    public async Task<MeetingAgendaResponse?> ProgressAsync(long id, AgendaProgressRequest request)
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        await WriteLocks.Employees(db);
        var parent = await db.MeetingAgendas.AsNoTracking().Where(x => x.MeetingAgendaId == id)
            .Select(x => new { x.MeetingOccurrenceId, x.MeetingOccurrence!.MeetingSeriesId }).SingleOrDefaultAsync();
        if (parent is null) return null;
        await MeetingSeriesLock.AcquireAsync(db, parent.MeetingSeriesId);
        var meeting = await MeetingLifecycle.LockAsync(db, parent.MeetingOccurrenceId) ?? throw new MeetingAccessException(404);
        await access.RequireOccurrence(parent.MeetingOccurrenceId, "start");
        if (!DiscussionOpen(meeting)) throw new RequestConflictException("Discussion progress can change only during a valid Active meeting. Refresh the agenda.");
        var item = (await db.MeetingAgendas.FromSqlInterpolated($"""SELECT * FROM "MeetingAgenda" WHERE "MeetingAgendaId"={id} FOR UPDATE""").ToListAsync()).Single();
        var before = await Read().SingleAsync(x => x.MeetingAgendaId == id);
        CheckVersion(before.Version, request.Version);
        var statuses = await DiscussionStatuses();
        if (statuses.Count != DiscussionStatusNames.Length) throw new RequestConflictException("Configure exactly one active Pending, In Progress, Completed, Skipped and Deferred agenda status before recording progress.");
        var progressing = await Read().AnyAsync(x => x.MeetingOccurrenceId == parent.MeetingOccurrenceId && x.IsDeleted == 'N' && x.StatusName == "In Progress");
        if (!DiscussionActions(before, progressing).Contains(request.Action))
            throw new RequestConflictException("That discussion transition is unavailable. Refresh the agenda; only one topic can be In Progress at a time.");
        if (request.Action is "skip" or "defer" or "reopen" && request.Note is null)
            throw new RequestValidationException("Enter a reason when skipping, deferring or reopening a topic.");
        var target = request.Action switch { "start" => "In Progress", "complete" => "Completed", "skip" => "Skipped", "defer" => "Deferred", _ => "Pending" };
        item.AgendaStatusId = statuses[target]; item.ModifiedBy = access.EmployeeId; item.ModifiedOn = MeetingLifecycle.UtcNow();
        await db.SaveChangesAsync();
        var oldValue = JsonSerializer.Serialize(new { before.AgendaStatusId, before.StatusName });
        var newValue = JsonSerializer.Serialize(new { item.AgendaStatusId, StatusName = target });
        var action = "AgendaDiscussion" + (request.Action switch { "start" => "Started", "complete" => "Completed", "skip" => "Skipped", "defer" => "Deferred", _ => "Reopened" });
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId","EntityName","EntityId","ActionType","OldValue","NewValue","ChangedBy","ChangedOn","Remarks")
            VALUES ({parent.MeetingOccurrenceId},'MeetingAgenda',{id},{action},CAST({oldValue} AS jsonb),CAST({newValue} AS jsonb),
                {access.EmployeeId},CAST({item.ModifiedOn.Value.ToString("O")} AS timestamp without time zone),{request.Note})
            """);
        var response = await Read().SingleAsync(x => x.MeetingAgendaId == id);
        await tx.CommitAsync(); return response;
    }
    public async Task<AgendaProgressHistoryPage> ProgressHistoryAsync(long id, long? beforeId)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
        var item = await GetByIdAsync(id) ?? throw new MeetingAccessException(404);
        var rows = await db.Database.SqlQuery<AgendaProgressHistoryEntry>($"""
            SELECT a."MeetingAuditLogId" AS "AuditId",a."ActionType",a."ChangedOn",a."Remarks" AS "Note",
                COALESCE(e."EmployeeName",'Unknown employee') AS "ChangedByName",
                a."OldValue"->>'StatusName' AS "FromStatus", a."NewValue"->>'StatusName' AS "ToStatus"
            FROM "MeetingAuditLog" a LEFT JOIN "Employees" e ON e."EmployeeId"=a."ChangedBy"
            WHERE a."EntityName"='MeetingAgenda' AND a."EntityId"={id} AND a."MeetingOccurrenceId"={item.MeetingOccurrenceId}
                AND a."ActionType" IN ('AgendaDiscussionStarted','AgendaDiscussionCompleted','AgendaDiscussionSkipped','AgendaDiscussionDeferred','AgendaDiscussionReopened')
            """).Where(x => !beforeId.HasValue || x.AuditId < beforeId.Value).OrderByDescending(x => x.AuditId).Take(21).ToListAsync();
        await tx.CommitAsync(); return new(rows.Take(20).ToList(), rows.Count > 20 ? rows[19].AuditId : null);
    }
    private static string Snapshot(MeetingAgenda item) => JsonSerializer.Serialize(new { item.MeetingAgendaId, item.MeetingOccurrenceId,
        item.SequenceNo, item.AgendaTitle, item.AgendaDescription, item.PresenterEmployeeId, item.EstimatedMinutes, item.Remarks,
        item.AgendaStatusId, item.IsDeleted, item.DeletedBy, item.DeletedOn, item.DeleteReason, item.CreatedBy, item.CreatedOn, item.ModifiedBy, item.ModifiedOn });
    private Task Audit(MeetingAgenda item, string? before, string action)
    {
        var after = Snapshot(item); var clock = MeetingLifecycle.UtcNow().ToString("O");
        return db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId", "EntityName", "EntityId", "ActionType", "OldValue", "NewValue", "ChangedBy", "ChangedOn")
            VALUES ({item.MeetingOccurrenceId}, 'MeetingAgenda', {item.MeetingAgendaId}, {action}, CAST({before} AS jsonb), CAST({after} AS jsonb),
                {access.EmployeeId}, CAST({clock} AS timestamp without time zone))
            """);
    }
}
