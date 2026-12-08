using System.Security.Claims;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.SignalR;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// One API instance owns live connections; the database retains attendance across reconnects/restarts.
public sealed class RoomRuntime
{
    public Guid InstanceId { get; } = Guid.NewGuid();
    public SemaphoreSlim Gate { get; } = new(1, 1);
    internal Dictionary<string, MediaEndpoint> Media { get; } = [];
    internal Dictionary<long, RoomChatBuffer> Chats { get; } = [];
}
public sealed record RoomMember(int EmployeeId, string EmployeeName, bool IsYou, long? GuestId = null);
public sealed record RoomVisit(DateTime JoinedOn, DateTime? LeftOn, string? CloseReason);
public sealed record RoomState(long MeetingOccurrenceId, string MeetingTitle, string StatusName, bool CanEnd,
    List<RoomMember> Members, DateTime? FirstJoinedOn, DateTime? LastLeftOn, int AttendedMinutes, List<RoomVisit> Visits,
    List<MediaPeer> MediaPeers, int MediaCapacity, bool MediaAllowed);

public sealed partial class MeetingRoomService(ApplicationDbContext db, AuthDbContext auth, MeetingAccess access,
    RoomRuntime runtime, IHubContext<CallHub> hub, WebRtcConfiguration mediaConfiguration, GuestIdentityStore guests)
{
    private readonly List<(string Connection, string Reason)> closed = [];
    private const int LeaseSeconds = 45;

    private async Task<ClaimsPrincipal?> Identity(Guid sessionId)
    {
        var account = await (from session in auth.Sessions.AsNoTracking()
                             join user in auth.Accounts.AsNoTracking() on session.AccountId equals user.Id
                             where session.Id == sessionId && session.ExpiresAt > DateTime.UtcNow && user.Enabled && !user.MustChangePassword
                             select user).SingleOrDefaultAsync();
        var employee = account is null ? null : await SessionEvents.Employee(auth, account.EmployeeId);
        if (employee is not null) return SessionEvents.Principal(account!, employee, sessionId);
        var guest = await guests.Find(sessionId);
        return guest is null ? null : GuestIdentityStore.Principal(guest, sessionId);
    }
    private async Task RequireIdentity(Guid session)
    {
        access.UseRoomIdentity(await Identity(session) ?? throw new MeetingAccessException(403));
    }
    private async Task<bool> CanRead(Guid session, long occurrence)
    {
        try { await RequireIdentity(session); await access.RequireOccurrence(occurrence); return true; }
        catch (MeetingAccessException) { return false; }
    }

    public async Task<RoomState> Join(long occurrenceId, string connection, Guid session)
    {
        if (occurrenceId <= 0) throw new RequestValidationException("Select a valid meeting.");
        await runtime.Gate.WaitAsync();
        try
        {
            var guest = await guests.Find(session);
            if (guest is not null) return await JoinGuest(occurrenceId, connection, session, guest);
            await using (var transaction = await db.Database.BeginTransactionAsync())
            {
                var meeting = await MeetingLifecycle.LockAsync(db, occurrenceId) ?? throw new MeetingAccessException(404);
                await RequireIdentity(session); await access.RequireOccurrence(occurrenceId); MeetingLifecycle.RequireActive(meeting);
                await Reconcile(meeting);
                // Reconciliation checks other identities; restore this caller before recording an actor.
                await RequireIdentity(session); await access.RequireOccurrence(occurrenceId);
                var existing = await db.RoomPresences.SingleOrDefaultAsync(x => x.ConnectionId == connection);
                if (existing is not null && (existing.MeetingOccurrenceId != occurrenceId || existing.SessionId != session))
                    throw new RequestConflictException("Leave your current room before joining another meeting.");
                var now = MeetingLifecycle.UtcNow();
                await RoomAttendance.Join(db, occurrenceId, access.EmployeeId, now);
                if (existing is null) db.RoomPresences.Add(new MeetingRoomPresence { ConnectionId = connection, MeetingOccurrenceId = occurrenceId,
                    EmployeeId = access.EmployeeId, SessionId = session, InstanceId = runtime.InstanceId, LastSeenOn = now });
                else existing.LastSeenOn = now;
                await db.SaveChangesAsync(); await transaction.CommitAsync();
            }
            await Publish(occurrenceId);
            return await Snapshot(occurrenceId, session);
        }
        finally { runtime.Gate.Release(); }
    }

    public async Task<RoomState> Heartbeat(string connection, Guid session)
    {
        await runtime.Gate.WaitAsync();
        try
        {
            if (await db.GuestRoomPresences.AnyAsync(p => p.ConnectionId == connection)) return await GuestHeartbeat(connection, session);
            var row = await db.RoomPresences.AsNoTracking().SingleOrDefaultAsync(x => x.ConnectionId == connection && x.SessionId == session);
            if (row is null) throw new RequestConflictException("You are no longer in the room. Join again to continue.");
            var ended = false;
            await using (var transaction = await db.Database.BeginTransactionAsync())
            {
                var meeting = await MeetingLifecycle.LockAsync(db, row.MeetingOccurrenceId) ?? throw new MeetingAccessException(404);
                await RequireIdentity(session); await access.RequireOccurrence(row.MeetingOccurrenceId);
                ended = meeting.MeetingStatus?.StatusName != "Active" || meeting.ActualEndDateTime.HasValue;
                // EndMeeting commits before the maintenance broadcast. A heartbeat in that gap
                // must deliver closure instead of failing and disconnecting before RoomClosed arrives.
                if (ended) await Reconcile(meeting);
                else
                {
                    MeetingLifecycle.RequireActive(meeting);
                    var presence = await db.RoomPresences.SingleAsync(x => x.ConnectionId == connection);
                    if (presence.LastSeenOn < MeetingLifecycle.UtcNow().AddSeconds(-LeaseSeconds))
                        throw new RequestConflictException("Your room connection expired. Leave and rejoin to continue.");
                    presence.LastSeenOn = MeetingLifecycle.UtcNow();
                    var interval = await (from visit in db.AttendanceIntervals join attendance in db.MeetingAttendances on visit.MeetingAttendanceId equals attendance.MeetingAttendanceId
                                          where attendance.MeetingOccurrenceId == row.MeetingOccurrenceId && attendance.EmployeeId == row.EmployeeId && visit.LeftOn == null select visit).SingleAsync();
                    interval.LastSeenOn = presence.LastSeenOn;
                }
                await db.SaveChangesAsync(); await transaction.CommitAsync();
            }
            if (ended) await Publish(row.MeetingOccurrenceId);
            return await Snapshot(row.MeetingOccurrenceId, session);
        }
        finally { runtime.Gate.Release(); }
    }

    public async Task Leave(string connection, string reason = "Left")
    {
        await runtime.Gate.WaitAsync();
        try
        {
            var row = await db.RoomPresences.AsNoTracking().SingleOrDefaultAsync(x => x.ConnectionId == connection);
            if (row is null) { await LeaveGuest(connection, reason); return; }
            await using (var transaction = await db.Database.BeginTransactionAsync())
            {
                var meeting = await MeetingLifecycle.LockAsync(db, row.MeetingOccurrenceId);
                var presence = await db.RoomPresences.SingleOrDefaultAsync(x => x.ConnectionId == connection);
                if (presence is not null)
                {
                    db.RoomPresences.Remove(presence); await db.SaveChangesAsync();
                    if (!await db.RoomPresences.AnyAsync(x => x.MeetingOccurrenceId == row.MeetingOccurrenceId && x.EmployeeId == row.EmployeeId))
                    {
                        var attendance = await db.MeetingAttendances.SingleAsync(x => x.MeetingOccurrenceId == row.MeetingOccurrenceId && x.EmployeeId == row.EmployeeId);
                        if (!attendance.LeaveTime.HasValue) await RoomAttendance.Close(db, attendance, meeting?.ActualEndDateTime ?? MeetingLifecycle.UtcNow(), reason);
                    }
                    await db.SaveChangesAsync();
                }
                await transaction.CommitAsync();
            }
            await Publish(row.MeetingOccurrenceId);
        }
        finally { runtime.Gate.Release(); }
    }

    public async Task Maintain(long occurrenceId)
    {
        await runtime.Gate.WaitAsync();
        try
        {
            await using (var transaction = await db.Database.BeginTransactionAsync())
            {
                var meeting = await MeetingLifecycle.LockAsync(db, occurrenceId);
                if (meeting is not null) await Reconcile(meeting);
                await transaction.CommitAsync();
            }
            await Publish(occurrenceId);
        }
        finally { runtime.Gate.Release(); }
    }

    private async Task Reconcile(MeetingOccurrence meeting)
    {
        var now = MeetingLifecycle.UtcNow();
        var present = await db.RoomPresences.Where(x => x.MeetingOccurrenceId == meeting.MeetingOccurrenceId).ToListAsync();
        foreach (var row in present.ToList())
        {
            var reason = meeting.MeetingStatus?.StatusName != "Active" || meeting.ActualEndDateTime.HasValue ? "MeetingEnded" :
                row.InstanceId != runtime.InstanceId ? "ServerRestart" : row.LastSeenOn < now.AddSeconds(-LeaseSeconds) ? "ConnectionExpired" :
                !await CanRead(row.SessionId, meeting.MeetingOccurrenceId) ? "AccessRemoved" : null;
            if (reason is null) continue;
            present.Remove(row); db.RoomPresences.Remove(row); closed.Add((row.ConnectionId, reason));
        }
        var open = await (from visit in db.AttendanceIntervals join attendance in db.MeetingAttendances on visit.MeetingAttendanceId equals attendance.MeetingAttendanceId
                          where attendance.MeetingOccurrenceId == meeting.MeetingOccurrenceId && visit.LeftOn == null select attendance).ToListAsync();
        foreach (var attendance in open)
        {
            var interval = await db.AttendanceIntervals.SingleAsync(x => x.MeetingAttendanceId == attendance.MeetingAttendanceId && x.LeftOn == null);
            var remaining = present.Where(x => x.EmployeeId == attendance.EmployeeId).ToList();
            if (remaining.Count > 0) { interval.LastSeenOn = new[] { interval.LastSeenOn, remaining.Max(x => x.LastSeenOn) }.Max(); continue; }
            await RoomAttendance.Close(db, attendance, meeting.ActualEndDateTime ?? interval.LastSeenOn, meeting.ActualEndDateTime.HasValue ? "MeetingEnded" : "ConnectionClosed");
        }
        await ReconcileGuests(meeting);
        await db.SaveChangesAsync();
    }

    private async Task<RoomState> Snapshot(long occurrence, Guid session)
    {
        await RequireIdentity(session); await access.RequireOccurrence(occurrence);
        var employee = access.EmployeeId;
        var guestId = access.GuestId;
        var meeting = await db.MeetingOccurrences.AsNoTracking().Include(x => x.MeetingSeries).Include(x => x.MeetingStatus).SingleAsync(x => x.MeetingOccurrenceId == occurrence);
        var members = await Members(occurrence, employee, guestId);
        if (guestId.HasValue) return await GuestSnapshot(meeting, guestId.Value, members);
        var attendance = await db.MeetingAttendances.AsNoTracking().SingleOrDefaultAsync(x => x.MeetingOccurrenceId == occurrence && x.EmployeeId == employee);
        var visits = attendance is null ? [] : await db.AttendanceIntervals.AsNoTracking().Where(x => x.MeetingAttendanceId == attendance.MeetingAttendanceId).OrderBy(x => x.JoinedOn).ToListAsync();
        var canEnd = false;
        try { await access.RequireOccurrence(occurrence, "end"); canEnd = MeetingLifecycle.AllowedActions(meeting).Contains("end"); }
        catch (MeetingAccessException) { }
        return new RoomState(occurrence, meeting.MeetingSeries?.Title ?? "Meeting", meeting.MeetingStatus?.StatusName ?? "Unavailable", canEnd,
            members, attendance?.JoinTime, attendance?.LeaveTime,
            RoomAttendance.TotalMinutes(visits, MeetingLifecycle.UtcNow()), visits.Select(x => new RoomVisit(x.JoinedOn, x.LeftOn, x.CloseReason)).ToList(),
            runtime.Media.Values.Where(x => x.Occurrence == occurrence).Select(x => x.Peer).ToList(), mediaConfiguration.Capacity, await MediaAllowed(occurrence));
    }

    private async Task Publish(long occurrence)
    {
        var connections = await db.RoomPresences.AsNoTracking().Where(x => x.MeetingOccurrenceId == occurrence).Select(x => x.ConnectionId)
            .Union(db.GuestRoomPresences.Where(x=>x.MeetingOccurrenceId==occurrence).Select(x=>x.ConnectionId)).ToListAsync();
        if (connections.Count == 0) runtime.Chats.Remove(occurrence);
        var mediaAllowed = await MediaAllowed(occurrence);
        foreach (var pair in runtime.Media.Where(x => x.Value.Occurrence == occurrence && (!mediaAllowed || !connections.Contains(x.Key))).ToList())
            runtime.Media.Remove(pair.Key);
        foreach (var entry in closed) await hub.Clients.Client(entry.Connection).SendAsync("RoomClosed", entry.Reason);
        closed.Clear();
        var recipients = await db.RoomPresences.AsNoTracking().Where(x => x.MeetingOccurrenceId == occurrence).ToListAsync();
        recipients.AddRange((await db.GuestRoomPresences.AsNoTracking().Where(x=>x.MeetingOccurrenceId==occurrence).ToListAsync()).Select(GuestPresence));
        foreach (var recipient in recipients)
        {
            // SignalR caches its handshake identity. Revalidate before every private push.
            try { await hub.Clients.Client(recipient.ConnectionId).SendAsync("RoomUpdated", await Snapshot(occurrence, recipient.SessionId)); }
            catch (MeetingAccessException) { }
        }
    }
}
public sealed class RoomEmployee
{
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = "";
}
