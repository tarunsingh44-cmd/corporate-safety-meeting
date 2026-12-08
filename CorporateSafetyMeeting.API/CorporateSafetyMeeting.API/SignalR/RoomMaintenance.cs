using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.SignalR;

public sealed class RoomMaintenance(IServiceScopeFactory scopes, ILogger<RoomMaintenance> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    using var scope = scopes.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                    var ids = await db.RoomPresences.Select(x => x.MeetingOccurrenceId).Union(
                        from interval in db.AttendanceIntervals join attendance in db.MeetingAttendances on interval.MeetingAttendanceId equals attendance.MeetingAttendanceId
                        where interval.LeftOn == null select attendance.MeetingOccurrenceId)
                        .Union(db.GuestRoomPresences.Select(p=>p.MeetingOccurrenceId))
                        .Union(db.GuestRoomVisits.Where(v=>v.LeftOn==null).Select(v=>v.MeetingOccurrenceId)).ToListAsync(stoppingToken);
                    foreach (var id in ids)
                    {
                        using var roomScope = scopes.CreateScope();
                        await roomScope.ServiceProvider.GetRequiredService<MeetingRoomService>().Maintain(id);
                    }
                }
                catch (Exception exception) when (!stoppingToken.IsCancellationRequested) { logger.LogError(exception, "Room presence reconciliation failed; it will be retried."); }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }
}
