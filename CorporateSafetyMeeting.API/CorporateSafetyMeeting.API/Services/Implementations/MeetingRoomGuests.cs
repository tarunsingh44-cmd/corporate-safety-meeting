using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed partial class MeetingRoomService
{
    private async Task<MeetingRoomPresence?> Presence(string connection, Guid? session = null)
    {
        var employee = await db.RoomPresences.AsNoTracking().SingleOrDefaultAsync(p=>p.ConnectionId==connection && (!session.HasValue||p.SessionId==session));
        if(employee is not null)return employee;
        var g=await db.GuestRoomPresences.AsNoTracking().SingleOrDefaultAsync(p=>p.ConnectionId==connection&&(!session.HasValue||p.SessionId==session));
        return g is null?null:GuestPresence(g);
    }
    private static MeetingRoomPresence GuestPresence(GuestRoomPresence g)=>new(){ConnectionId=g.ConnectionId,MeetingOccurrenceId=g.MeetingOccurrenceId,
        EmployeeId=0,GuestId=g.GuestId,SessionId=g.SessionId,InstanceId=g.InstanceId,LastSeenOn=g.LastSeenOn};
    private async Task<string> PresenceName(MeetingRoomPresence p)
    {
        if(p.GuestId.HasValue)return (await guests.Find(p.SessionId))?.Name ?? throw new MeetingAccessException(403);
        return (await SessionEvents.Employee(auth,p.EmployeeId))?.EmployeeName ?? throw new MeetingAccessException(403);
    }
    private async Task<RoomState> JoinGuest(long id,string connection,Guid session,GuestIdentity guest)
    {
        await using(var tx=await db.Database.BeginTransactionAsync())
        {
            var m=await MeetingLifecycle.LockAsync(db,id)??throw new MeetingAccessException(404);
            await RequireIdentity(session);await access.RequireOccurrence(id);MeetingLifecycle.RequireActive(m);
            await Reconcile(m);await RequireIdentity(session);await access.RequireOccurrence(id);
            var existing=await db.GuestRoomPresences.SingleOrDefaultAsync(p=>p.ConnectionId==connection);
            if(existing is not null&&(existing.MeetingOccurrenceId!=id||existing.SessionId!=session))throw new RequestConflictException("Leave the current room before joining.");
            var now=MeetingLifecycle.UtcNow();
            if(existing is null)db.GuestRoomPresences.Add(new(){ConnectionId=connection,MeetingOccurrenceId=id,GuestId=guest.GuestId,SessionId=session,InstanceId=runtime.InstanceId,LastSeenOn=now});
            else existing.LastSeenOn=now;
            var visit=await db.GuestRoomVisits.SingleOrDefaultAsync(v=>v.GuestId==guest.GuestId&&v.LeftOn==null);
            if(visit is null)db.GuestRoomVisits.Add(new(){GuestId=guest.GuestId,MeetingOccurrenceId=id,JoinedOn=now,LastSeenOn=now});
            else visit.LastSeenOn=now;
            await db.SaveChangesAsync();await tx.CommitAsync();
        }
        await Publish(id);return await Snapshot(id,session);
    }
    private async Task<RoomState> GuestHeartbeat(string connection,Guid session)
    {
        var row=await db.GuestRoomPresences.AsNoTracking().SingleOrDefaultAsync(p=>p.ConnectionId==connection&&p.SessionId==session)??throw new MeetingAccessException(403);
        var ended=false;
        await using(var tx=await db.Database.BeginTransactionAsync())
        {
            var m=await MeetingLifecycle.LockAsync(db,row.MeetingOccurrenceId)??throw new MeetingAccessException(404);
            await RequireIdentity(session);await access.RequireOccurrence(row.MeetingOccurrenceId);
            ended=m.MeetingStatus!.StatusName!="Active"||m.ActualEndDateTime.HasValue;
            if(ended)await Reconcile(m);
            else
            {
                MeetingLifecycle.RequireActive(m);
                if(row.InstanceId!=runtime.InstanceId||row.LastSeenOn<MeetingLifecycle.UtcNow().AddSeconds(-LeaseSeconds))throw new RequestConflictException("Your room connection expired. Rejoin to continue.");
                var p=await db.GuestRoomPresences.SingleAsync(p=>p.ConnectionId==connection);
                p.LastSeenOn=MeetingLifecycle.UtcNow();
                var v=await db.GuestRoomVisits.SingleAsync(v=>v.GuestId==row.GuestId&&v.LeftOn==null);v.LastSeenOn=p.LastSeenOn;
            }
            await db.SaveChangesAsync();await tx.CommitAsync();
        }
        if(ended)await Publish(row.MeetingOccurrenceId);
        return await Snapshot(row.MeetingOccurrenceId,session);
    }
    private async Task LeaveGuest(string connection,string reason)
    {
        var row=await db.GuestRoomPresences.AsNoTracking().SingleOrDefaultAsync(p=>p.ConnectionId==connection);if(row is null)return;
        await using(var tx=await db.Database.BeginTransactionAsync())
        {
            var meeting=await MeetingLifecycle.LockAsync(db,row.MeetingOccurrenceId);
            var presence=await db.GuestRoomPresences.SingleOrDefaultAsync(p=>p.ConnectionId==connection);
            if(presence is not null){db.GuestRoomPresences.Remove(presence);await db.SaveChangesAsync();}
            if(!await db.GuestRoomPresences.AnyAsync(p=>p.GuestId==row.GuestId))
            {
                var visit=await db.GuestRoomVisits.SingleOrDefaultAsync(v=>v.GuestId==row.GuestId&&v.LeftOn==null);
                if(visit is not null)CloseGuestVisit(visit,reason=="Left"?MeetingLifecycle.UtcNow():visit.LastSeenOn,reason);
            }
            await db.SaveChangesAsync();await tx.CommitAsync();
        }
        await Publish(row.MeetingOccurrenceId);
    }
    private static void CloseGuestVisit(GuestRoomVisit v,DateTime at,string reason)
    {
        v.LeftOn=at<v.JoinedOn?v.JoinedOn:at;v.CloseReason=reason;
    }
    private async Task ReconcileGuests(MeetingOccurrence meeting)
    {
        var now=MeetingLifecycle.UtcNow();var present=await db.GuestRoomPresences.Where(p=>p.MeetingOccurrenceId==meeting.MeetingOccurrenceId).ToListAsync();
        foreach(var p in present.ToList())
        {
            var reason=meeting.MeetingStatus?.StatusName!="Active"||meeting.ActualEndDateTime.HasValue?"MeetingEnded":
                p.InstanceId!=runtime.InstanceId?"ServerRestart":p.LastSeenOn<now.AddSeconds(-LeaseSeconds)?"ConnectionExpired":
                !await CanRead(p.SessionId,meeting.MeetingOccurrenceId)?"AccessRemoved":null;
            if(reason is null)continue;
            present.Remove(p);db.GuestRoomPresences.Remove(p);closed.Add((p.ConnectionId,reason));
        }
        foreach(var visit in await db.GuestRoomVisits.Where(v=>v.MeetingOccurrenceId==meeting.MeetingOccurrenceId&&v.LeftOn==null).ToListAsync())
        {
            var remaining=present.Where(p=>p.GuestId==visit.GuestId).ToList();
            if(remaining.Count>0){visit.LastSeenOn=new[]{visit.LastSeenOn,remaining.Max(p=>p.LastSeenOn)}.Max();continue;}
            CloseGuestVisit(visit,meeting.ActualEndDateTime??visit.LastSeenOn,meeting.ActualEndDateTime.HasValue?"MeetingEnded":"ConnectionClosed");
        }
    }
    private async Task<List<RoomMember>> Members(long occurrence,int employee,long? guestId)
    {
        var employees=await db.Database.SqlQuery<RoomEmployee>($"""
          SELECT DISTINCT e."EmployeeId",e."EmployeeName" FROM "MeetingRoomPresence" p JOIN "Employees" e ON e."EmployeeId"=p."EmployeeId" WHERE p."MeetingOccurrenceId"={occurrence}
          """).ToListAsync();
        var external=await (from p in db.GuestRoomPresences.AsNoTracking() join g in db.GuestInvitations.AsNoTracking() on p.GuestId equals g.Id
            where p.MeetingOccurrenceId==occurrence select new{g.Id,g.Name}).Distinct().ToListAsync();
        return employees.Select(e=>new RoomMember(e.EmployeeId,e.EmployeeName,!guestId.HasValue&&e.EmployeeId==employee))
            .Concat(external.Select(g=>new RoomMember(0,g.Name,g.Id==guestId,g.Id))).OrderBy(x=>x.EmployeeName).ToList();
    }
    private async Task<RoomState> GuestSnapshot(MeetingOccurrence meeting,long guestId,List<RoomMember> members)
    {
        var visits=await db.GuestRoomVisits.AsNoTracking().Where(v=>v.GuestId==guestId).OrderBy(v=>v.JoinedOn).ToListAsync();
        return new(meeting.MeetingOccurrenceId,meeting.MeetingSeries!.Title,meeting.MeetingStatus!.StatusName,false,members,
            visits.FirstOrDefault()?.JoinedOn,visits.Any(v=>v.LeftOn==null)?null:visits.LastOrDefault()?.LeftOn,
            (int)Math.Min(int.MaxValue,Math.Floor(visits.Sum(v=>Math.Max(0,((v.LeftOn??v.LastSeenOn)-v.JoinedOn).TotalSeconds))/60)),
            visits.Select(v=>new RoomVisit(v.JoinedOn,v.LeftOn,v.CloseReason)).ToList(),
            runtime.Media.Values.Where(e=>e.Occurrence==meeting.MeetingOccurrenceId).Select(e=>e.Peer).ToList(),mediaConfiguration.Capacity,await MediaAllowed(meeting.MeetingOccurrenceId));
    }
}
