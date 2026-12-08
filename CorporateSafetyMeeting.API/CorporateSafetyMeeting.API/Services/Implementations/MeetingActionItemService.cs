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

public sealed class MeetingActionItemService(ApplicationDbContext db, MeetingAccess access) : IMeetingActionItemService
{
    private IQueryable<MeetingActionItemResponse> Read() => db.Database.SqlQuery<MeetingActionItemResponse>($"""
        SELECT a.*, a.xmin::text AS "Version", p."PriorityName", s."StatusName", COALESCE(s."IsDeleted" = 'N', false) AS "StatusActive",
            e."EmployeeName" AS "AssignedToName", e."EmployeeCode" AS "AssignedToCode", g."AgendaTitle", c."EmployeeName" AS "ClosedByName"
        FROM "MeetingActionItem" a JOIN "PriorityMaster" p ON p."PriorityId" = a."PriorityId"
        JOIN "ActionItemStatusMaster" s ON s."ActionItemStatusId" = a."ActionItemStatusId"
        LEFT JOIN "Employees" e ON e."EmployeeId" = a."AssignedToEmployeeId"
        LEFT JOIN "Employees" c ON c."EmployeeId" = a."ClosedBy"
        LEFT JOIN "MeetingAgenda" g ON g."MeetingAgendaId" = a."MeetingAgendaId"
        """);
    private IQueryable<ActionOwner> Owners(long id) => db.Database.SqlQuery<ActionOwner>($"""
        SELECT DISTINCT e."EmployeeId", e."EmployeeName", e."EmployeeCode" FROM "Employees" e
        JOIN "MeetingParticipant" p ON p."EmployeeId" = e."EmployeeId"
        JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = p."ParticipantRoleId"
        WHERE p."MeetingOccurrenceId" = {id} AND p."IsDeleted" = 'N' AND e."IsDeleted" = 'N' AND r."IsDeleted" = 'N'
        """);
    private Task<MeetingOccurrence> Meeting(long id) => db.MeetingOccurrences.AsNoTracking().Include(m => m.MeetingStatus).Include(m => m.MeetingSeries)
        .SingleAsync(m => m.MeetingOccurrenceId == id);
    private static bool Writable(MeetingOccurrence m)
    {
        var now = MeetingLifecycle.UtcNow();
        return m.MeetingStatus?.IsDeleted == 'N' && m.ActualStartDateTime.HasValue && m.ActualStartDateTime <= now &&
            !m.CancelledOn.HasValue && !m.CancelledBy.HasValue && string.IsNullOrEmpty(m.CancellationReason) &&
            (m.MeetingStatus.StatusName == "Active" && !m.ActualEndDateTime.HasValue ||
             m.MeetingStatus.StatusName == "Completed" && m.ActualEndDateTime.HasValue && m.ActualEndDateTime >= m.ActualStartDateTime && m.ActualEndDateTime <= now);
    }
    private static bool Working(MeetingActionItemResponse a) => a.StatusActive && a.StatusName is "Open" or "In Progress" && !a.ClosedBy.HasValue && !a.ClosedOn.HasValue;
    private static bool Terminal(MeetingActionItemResponse a) => a.StatusActive && a.StatusName is "Completed" or "Cancelled" && a.ClosedBy.HasValue && a.ClosedOn.HasValue;
    private ActionItemView View(MeetingActionItemResponse item, bool manager, bool writable, HashSet<int> owners, DateOnly today)
    {
        var eligible = item.AssignedToEmployeeId.HasValue && owners.Contains(item.AssignedToEmployeeId.Value);
        var working = Working(item); var actions = new List<string>();
        if (writable && item.IsDeleted == 'N')
        {
            if (working)
            {
                if (eligible && (manager || item.AssignedToEmployeeId == access.EmployeeId))
                {
                    if (item.StatusName == "Open") actions.Add("start");
                    actions.Add("complete");
                }
                if (manager) actions.Add("cancel");
            }
            else if (manager && Terminal(item)) actions.Add("reopen");
        }
        return new(item, manager && writable && working && item.IsDeleted == 'N', eligible,
            working && item.TargetDate.HasValue && item.TargetDate < today, actions);
    }
    public async Task<ActionItemsPage> GetOccurrenceAsync(long id)
    {
        await using var transaction = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead) : null;
        await access.RequireOccurrence(id);
        if (!await db.MeetingOccurrences.AnyAsync(m => m.MeetingOccurrenceId == id)) throw new MeetingAccessException(404);
        var meeting = await Meeting(id); var manager = await access.ManagedOccurrences().ContainsAsync(id);
        var owners = await Owners(id).OrderBy(x => x.EmployeeName).ToListAsync(); var eligible = owners.Select(x => x.EmployeeId).ToHashSet();
        var writable = Writable(meeting); var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var records = await Read().Where(x => x.MeetingOccurrenceId == id && x.IsDeleted == 'N').OrderBy(x => x.TargetDate).ThenBy(x => x.MeetingActionItemId).ToListAsync();
        var priorities = manager ? await db.Database.SqlQuery<ActionPriority>($"""SELECT "PriorityId", "PriorityName" FROM "PriorityMaster" WHERE "IsDeleted" = 'N' ORDER BY "SortOrder", "PriorityId" """).ToListAsync() : [];
        var agenda = manager ? await db.MeetingAgendas.Where(x => x.MeetingOccurrenceId == id && x.IsDeleted == 'N')
            .OrderBy(x => x.SequenceNo).Select(x => new ActionAgenda(x.MeetingAgendaId, x.AgendaTitle)).ToListAsync() : [];
        var message = !writable ? "Action items are read-only. A valid Active or Completed meeting is required for changes." :
            manager ? "Assign work to active meeting participants. Assignees can start and complete their own work. Completion needs a note; cancellation and reopening need a reason." :
            "You can read this meeting's action items and start or complete your own assignments. Ask the organizer to change owners or due dates.";
        var result = new ActionItemsPage(id, meeting.MeetingCode, meeting.MeetingSeries!.Title, meeting.MeetingStatus!.StatusName,
            manager, manager && writable, message, today, records.Select(x => View(x, manager, writable, eligible, today)).ToList(),
            manager ? owners : [], priorities, agenda);
        if (transaction is not null) await transaction.CommitAsync(); return result;
    }
    public async Task<ActionItemView?> GetByIdAsync(long id)
    {
        var occurrence = await db.MeetingActionItems.AsNoTracking().Where(x => x.MeetingActionItemId == id && x.IsDeleted == 'N').Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync();
        return occurrence.HasValue ? (await GetOccurrenceAsync(occurrence.Value)).Items.SingleOrDefault(x => x.Item.MeetingActionItemId == id) : null;
    }
    private async Task<MeetingOccurrence> LockMeeting(long id, bool manage)
    {
        // Waits while an employee is being archived; then occurrence and action row locks.
        await WriteLocks.Employees(db);
        var meeting = await MeetingLifecycle.LockAsync(db, id);
        await access.RequireOccurrence(id, manage ? "manage" : "read");
        if (meeting is null) throw new MeetingAccessException(404);
        if (!Writable(meeting)) throw new RequestConflictException("This meeting no longer allows action changes. Refresh; a valid Active or Completed meeting is required.");
        return meeting;
    }
    private async Task<MeetingActionItem?> LockItem(long id, string version, bool manage)
    {
        var occurrence = await db.MeetingActionItems.AsNoTracking().Where(x => x.MeetingActionItemId == id && x.IsDeleted == 'N').Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync();
        if (!occurrence.HasValue) return null;
        await LockMeeting(occurrence.Value, manage);
        var item = (await db.MeetingActionItems.FromSqlInterpolated($"""SELECT * FROM "MeetingActionItem" WHERE "MeetingActionItemId" = {id} FOR UPDATE""").ToListAsync()).SingleOrDefault();
        if (item is null || item.IsDeleted != 'N') return null;
        if (item.MeetingOccurrenceId != occurrence || (await Read().SingleAsync(x => x.MeetingActionItemId == id)).Version != version)
            throw new RequestConflictException("This action item changed since you opened it. Copy any unsaved text, close the editor and refresh.");
        return item;
    }
    private async Task<int> Status(string name)
    {
        var ids = await db.ActionItemStatuses.Where(x => x.StatusName == name && x.IsDeleted == 'N').Select(x => x.ActionItemStatusId).ToListAsync();
        if (ids.Count != 1) throw new RequestConflictException($"Exactly one active '{name}' action status must be configured.");
        return ids[0];
    }
    private async Task Apply(MeetingActionItem item, CreateMeetingActionItemRequest request)
    {
        if (item.MeetingOccurrenceId != request.MeetingOccurrenceId) throw new RequestValidationException("An action item cannot be moved to another meeting.");
        if (request.ActionItemStatusId.HasValue) throw new RequestValidationException("Status is controlled by the separate action transition operation.");
        if (!await Owners(item.MeetingOccurrenceId).AnyAsync(x => x.EmployeeId == request.AssignedToEmployeeId))
            throw new RequestValidationException("Select an active employee assigned to this meeting. Add or restore their participant assignment first.");
        if (!await db.Priorities.AnyAsync(x => x.PriorityId == request.PriorityId && x.IsDeleted == 'N'))
            throw new RequestValidationException("Select an active priority.");
        if (request.MeetingAgendaId.HasValue && !await db.MeetingAgendas.AnyAsync(x => x.MeetingAgendaId == request.MeetingAgendaId && x.MeetingOccurrenceId == item.MeetingOccurrenceId && x.IsDeleted == 'N'))
            throw new RequestValidationException("Select an active agenda topic from this meeting.");
        item.ActionDescription = request.ActionDescription; item.AssignedToEmployeeId = request.AssignedToEmployeeId;
        item.TargetDate = request.TargetDate; item.PriorityId = request.PriorityId; item.MeetingAgendaId = request.MeetingAgendaId;
    }
    public async Task<ActionItemView> CreateAsync(CreateMeetingActionItemRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(); await LockMeeting(request.MeetingOccurrenceId, true);
        if (await db.MeetingActionItems.CountAsync(x => x.MeetingOccurrenceId == request.MeetingOccurrenceId && x.IsDeleted == 'N') >= 500)
            throw new RequestConflictException("This meeting has reached the limit of 500 retained action items.");
        var item = new MeetingActionItem { MeetingOccurrenceId = request.MeetingOccurrenceId, CreatedBy = access.EmployeeId,
            CreatedOn = MeetingLifecycle.UtcNow(), IsDeleted = 'N', ActionItemStatusId = await Status("Open") };
        await Apply(item, request); db.MeetingActionItems.Add(item); await db.SaveChangesAsync();
        await Audit(item.MeetingActionItemId, null, "ActionCreated", null);
        if (item.AssignedToEmployeeId is int assignee) await WorkNotices.ActionAssigned(db, item.MeetingOccurrenceId, item.MeetingActionItemId, assignee, access.EmployeeId, item.ActionDescription);
        await transaction.CommitAsync();
        return (await GetByIdAsync(item.MeetingActionItemId))!;
    }
    public async Task<ActionItemView?> UpdateAsync(long id, UpdateMeetingActionItemRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(); var item = await LockItem(id, request.Version, true); if (item is null) return null;
        var before = await Read().SingleAsync(x => x.MeetingActionItemId == id);
        if (!Working(before)) throw new RequestConflictException("Only open or in-progress actions can be edited. Reopen a completed or cancelled action first.");
        await Apply(item, request); item.ModifiedBy = access.EmployeeId; item.ModifiedOn = MeetingLifecycle.UtcNow();
        await db.SaveChangesAsync(); await Audit(id, before, "ActionUpdated", null);
        if (item.AssignedToEmployeeId is int assignee && assignee != before.AssignedToEmployeeId)
            await WorkNotices.ActionAssigned(db, item.MeetingOccurrenceId, id, assignee, access.EmployeeId, item.ActionDescription);
        await transaction.CommitAsync();
        return await GetByIdAsync(id);
    }
    public async Task<ActionItemView?> TransitionAsync(long id, TransitionActionItemRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(); var item = await LockItem(id, request.Version, false); if (item is null) return null;
        var before = await Read().SingleAsync(x => x.MeetingActionItemId == id);
        var manager = await access.ManagedOccurrences().ContainsAsync(item.MeetingOccurrenceId);
        if (!manager && (item.AssignedToEmployeeId != access.EmployeeId || request.Action is "cancel" or "reopen")) throw new MeetingAccessException(403);
        var owners = (await Owners(item.MeetingOccurrenceId).ToListAsync()).Select(x => x.EmployeeId).ToHashSet();
        if (!View(before, manager, true, owners, DateOnly.FromDateTime(DateTime.UtcNow)).AllowedActions.Contains(request.Action))
            throw new RequestConflictException("That transition is not available. Refresh the action; its state or owner may have changed.");
        if (request.Action != "start" && string.IsNullOrWhiteSpace(request.Note))
            throw new RequestValidationException("Enter a completion note or a reason for cancellation/reopening.");
        var target = request.Action switch { "start" => "In Progress", "complete" => "Completed", "cancel" => "Cancelled", "reopen" => "Open", _ => throw new RequestValidationException("Unknown action.") };
        item.ActionItemStatusId = await Status(target); item.ModifiedBy = access.EmployeeId; item.ModifiedOn = MeetingLifecycle.UtcNow();
        if (request.Action is "complete" or "cancel") { item.ClosedBy = access.EmployeeId; item.ClosedOn = item.ModifiedOn; }
        else { item.ClosedBy = null; item.ClosedOn = null; }
        await db.SaveChangesAsync(); await Audit(id, before, "Action" + (request.Action switch { "start" => "Started", "complete" => "Completed", "cancel" => "Cancelled", _ => "Reopened" }), request.Note);
        await transaction.CommitAsync(); return await GetByIdAsync(id);
    }
    private async Task Audit(long id, MeetingActionItemResponse? before, string action, string? note)
    {
        var after = await Read().SingleAsync(x => x.MeetingActionItemId == id);
        var oldJson = before is null ? null : JsonSerializer.Serialize(before); var newJson = JsonSerializer.Serialize(after);
        var clock = MeetingLifecycle.UtcNow().ToString("O");
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId","EntityName","EntityId","ActionType","OldValue","NewValue","ChangedBy","ChangedOn","Remarks")
            VALUES ({after.MeetingOccurrenceId},'MeetingActionItem',{id},{action},CAST({oldJson} AS jsonb),CAST({newJson} AS jsonb),
                {access.EmployeeId},CAST({clock} AS timestamp without time zone),{note})
            """);
    }
    // Everything assigned to the signed-in employee, across the meetings they can still see, with the same
    // allowed actions as the meeting's own action page.
    public async Task<List<MyActionItem>> MineAsync()
    {
        var me = access.EmployeeId;
        var visible = await access.VisibleOccurrences().ToListAsync();
        var records = await Read().Where(x => x.AssignedToEmployeeId == me && x.IsDeleted == 'N' && visible.Contains(x.MeetingOccurrenceId)).ToListAsync();
        var ids = records.Select(x => x.MeetingOccurrenceId).Distinct().ToArray();
        var meetings = await db.MeetingOccurrences.AsNoTracking().Include(m => m.MeetingStatus).Include(m => m.MeetingSeries)
            .Where(m => ids.Contains(m.MeetingOccurrenceId)).ToDictionaryAsync(m => m.MeetingOccurrenceId);
        var managed = (await access.ManagedOccurrences().Where(x => ids.Contains(x)).ToListAsync()).ToHashSet();
        var member = (await db.Database.SqlQuery<long>($"""
            SELECT DISTINCT p."MeetingOccurrenceId" AS "Value" FROM "MeetingParticipant" p
            JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = p."ParticipantRoleId"
            JOIN "Employees" e ON e."EmployeeId" = p."EmployeeId"
            WHERE p."EmployeeId" = {me} AND p."IsDeleted" = 'N' AND r."IsDeleted" = 'N' AND e."IsDeleted" = 'N' AND p."MeetingOccurrenceId" = ANY({ids})
            """).ToListAsync()).ToHashSet();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        return records.Select(x =>
        {
            var meeting = meetings[x.MeetingOccurrenceId];
            var owners = member.Contains(x.MeetingOccurrenceId) ? new HashSet<int> { me } : [];
            return new MyActionItem(View(x, managed.Contains(x.MeetingOccurrenceId), Writable(meeting), owners, today),
                meeting.MeetingCode, meeting.MeetingSeries!.Title, meeting.ScheduledStartDateTime, meeting.TimeZone);
        }).OrderBy(x => Working(x.View.Item) ? 0 : 1).ThenByDescending(x => x.View.IsOverdue)
            .ThenBy(x => x.View.Item.TargetDate ?? DateOnly.MaxValue).ThenByDescending(x => x.View.Item.ClosedOn).ThenBy(x => x.View.Item.MeetingActionItemId).ToList();
    }

    public async Task<ActionHistoryPage> HistoryAsync(long id, long? beforeId)
    {
        var occurrence = await db.MeetingActionItems.AsNoTracking().Where(x => x.MeetingActionItemId == id && x.IsDeleted == 'N').Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync();
        if (!occurrence.HasValue) throw new MeetingAccessException(404); await access.RequireOccurrence(occurrence.Value, "manage");
        var events = await db.Database.SqlQuery<ActionAuditRow>($"""
            SELECT a."MeetingAuditLogId" AS "AuditId", a."ActionType", COALESCE(e."EmployeeName",'Unknown employee') AS "ChangedByName",
                a."ChangedOn", a."Remarks" AS "Note", a."OldValue"::text AS "Before", a."NewValue"::text AS "After"
            FROM "MeetingAuditLog" a LEFT JOIN "Employees" e ON e."EmployeeId" = a."ChangedBy"
            WHERE a."EntityName" = 'MeetingActionItem' AND a."EntityId" = {id} AND a."MeetingOccurrenceId" = {occurrence.Value}
            """).Where(x => !beforeId.HasValue || x.AuditId < beforeId.Value).OrderByDescending(x => x.AuditId).Take(21).ToListAsync();
        return new(events.Take(20).Select(x => new ActionHistoryEntry(x.AuditId, x.ActionType, x.ChangedByName, x.ChangedOn, x.Note,
            x.Before is null ? null : JsonSerializer.Deserialize<MeetingActionItemResponse>(x.Before),
            x.After is null ? null : JsonSerializer.Deserialize<MeetingActionItemResponse>(x.After))).ToList(), events.Count > 20 ? events[19].AuditId : null);
    }
}
public sealed class ActionAuditRow
{
    public long AuditId { get; set; }
    public string ActionType { get; set; } = "";
    public string ChangedByName { get; set; } = "";
    public DateTime? ChangedOn { get; set; }
    public string? Note { get; set; }
    public string? Before { get; set; }
    public string? After { get; set; }
}
