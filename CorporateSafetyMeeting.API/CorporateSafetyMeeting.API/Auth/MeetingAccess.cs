using System.Security.Claims;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Auth;

public sealed class MeetingAccess(ApplicationDbContext db, IHttpContextAccessor http)
{
    private ClaimsPrincipal? roomIdentity;
    internal void UseRoomIdentity(ClaimsPrincipal principal) => roomIdentity = principal;
    private ClaimsPrincipal User => roomIdentity ?? http.HttpContext?.User ?? new ClaimsPrincipal();
    public bool IsAdministrator => User.IsInRole("Administrator");
    public bool IsOrganizer => User.IsInRole("Organizer");
    public long? GuestId => User.IsInRole("Guest") && long.TryParse(User.FindFirstValue("guest_id"), out var id) ? id : null;
    public int EmployeeId => int.TryParse(User.FindFirstValue("employee_id"), out var id) ? id : 0;
    public IQueryable<long> ManagedSeries() => db.MeetingSeries
        .Where(x => IsAdministrator || (IsOrganizer && x.CreatedBy == EmployeeId)).Select(x => x.MeetingSeriesId);
    public IQueryable<long> ManagedOccurrences() => db.MeetingOccurrences
        .Where(x => ManagedSeries().Contains(x.MeetingSeriesId)).Select(x => x.MeetingOccurrenceId);

    private IQueryable<long> Memberships(bool hostOnly) => db.Database.SqlQuery<long>($"""
        SELECT p."MeetingOccurrenceId" AS "Value" FROM "MeetingParticipant" p
        JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = p."ParticipantRoleId"
        WHERE p."EmployeeId" = {EmployeeId} AND p."IsDeleted" = 'N' AND r."IsDeleted" = 'N'
          AND ({!hostOnly} OR r."RoleName" IN ('Host', 'Co Host'))
        """);
    public IQueryable<long> VisibleOccurrences() => ManagedOccurrences().Union(Memberships(false));
    private IQueryable<long> ControlledOccurrences() => ManagedOccurrences().Union(Memberships(true));

    public Task<bool> CanReviewAttendance(long id) => IsAdministrator ? Task.FromResult(true) : ControlledOccurrences().ContainsAsync(id);
    public Task<bool> CanLeadDiscussion(long id) => IsAdministrator ? Task.FromResult(true) : ControlledOccurrences().ContainsAsync(id);

    public async Task RequireSeries(long id)
    {
        if (!IsAdministrator && !await ManagedSeries().ContainsAsync(id)) throw new MeetingAccessException(404);
    }
    public async Task RequireOccurrence(long id, string operation = "read")
    {
        if (GuestId.HasValue)
        {
            if (User.FindFirstValue("guest_meeting") != id.ToString()) throw new MeetingAccessException(404);
            if (operation != "read") throw new MeetingAccessException(403);
            return;
        }
        if (IsAdministrator) return;
        if (!await VisibleOccurrences().ContainsAsync(id)) throw new MeetingAccessException(404);
        if (operation == "read") return;
        var allowed = operation is "start" or "end" ? ControlledOccurrences() : ManagedOccurrences();
        if (!await allowed.ContainsAsync(id)) throw new MeetingAccessException(403);
    }

    public async Task ApplyPermissions(List<MeetingOccurrenceResponse> meetings)
    {
        if (IsAdministrator) { foreach (var item in meetings) item.CanManageParticipants = true; return; }
        var ids = meetings.Select(x => x.MeetingOccurrenceId).ToArray();
        var managed = (await ManagedOccurrences().Where(x => ids.Contains(x)).ToListAsync()).ToHashSet();
        var controlled = (await ControlledOccurrences().Where(x => ids.Contains(x)).ToListAsync()).ToHashSet();
        foreach (var item in meetings)
        {
            item.CanManageParticipants = managed.Contains(item.MeetingOccurrenceId);
            item.AllowedActions = item.AllowedActions.Where(action => item.CanManageParticipants ||
                (controlled.Contains(item.MeetingOccurrenceId) && action is "start" or "end")).ToList();
        }
    }
}

public sealed class MeetingAccessException(int status, string? message = null) : Exception(message ?? (status == 404 ? "Meeting resource not found." : "You do not have permission to change this meeting."))
{
    public int Status { get; } = status;
}
