using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// Keeps meeting status in step with the clock:
//  * ends meetings left "Active" Meetings:AutoEndAfterHours (default 4) after their scheduled end with nobody in the room
//    (0 disables), so minutes and attendance review are not blocked forever by a forgotten End;
//  * extends never-ending recurring series (see RecurrenceExtender) so they keep a rolling year of meetings;
//  * tells assignees when an open action item passes its due date (Meetings:OverdueNotices, default on).
public sealed class MeetingClockWorker(IServiceScopeFactory scopes, IConfiguration configuration, ILogger<MeetingClockWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var seconds = Math.Clamp(configuration.GetValue("Meetings:ClockPollSeconds", 300), 1, 3600);
        var hours = configuration.GetValue("Meetings:AutoEndAfterHours", 4.0);
        var overdueNotices = configuration.GetValue("Meetings:OverdueNotices", true);
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(seconds));
        try
        {
            do
            {
                try { if (hours > 0) await EndForgottenMeetings(TimeSpan.FromHours(hours), stoppingToken); }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested) { logger.LogError(error, "Automatic meeting end pass failed; it will be retried."); }
                try
                {
                    using var scope = scopes.CreateScope();
                    await scope.ServiceProvider.GetRequiredService<RecurrenceExtender>().ExtendAll(stoppingToken);
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested) { logger.LogError(error, "Recurring series extension failed; it will be retried."); }
                try
                {
                    if (overdueNotices)
                    {
                        using var scope = scopes.CreateScope();
                        var raised = await WorkNotices.RaiseOverdue(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>(), stoppingToken);
                        if (raised > 0) logger.LogInformation("Sent {Count} overdue action item notices.", raised);
                    }
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested) { logger.LogError(error, "Overdue action notices failed; they will be retried."); }
            } while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }

    private async Task EndForgottenMeetings(TimeSpan grace, CancellationToken stoppingToken)
    {
        List<long> candidates;
        using (var scope = scopes.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            // Coarse filter only (scheduled clocks are local); AutoEndAsync applies the exact time-zone check under lock.
            var cutoff = MeetingLifecycle.UtcNow().AddHours(14) - grace; // unspecified-kind clock, as the column stores
            candidates = await db.MeetingOccurrences.AsNoTracking()
                .Where(x => x.ActualStartDateTime != null && x.ActualEndDateTime == null && x.ScheduledEndDateTime < cutoff
                    && x.MeetingStatus!.StatusName == "Active")
                .OrderBy(x => x.ScheduledEndDateTime).Select(x => x.MeetingOccurrenceId).Take(50).ToListAsync(stoppingToken);
        }
        foreach (var id in candidates)
        {
            stoppingToken.ThrowIfCancellationRequested();
            try
            {
                using var scope = scopes.CreateScope();
                if (await scope.ServiceProvider.GetRequiredService<IMeetingOccurrenceService>().AutoEndAsync(id, grace))
                    logger.LogInformation("Meeting occurrence {MeetingOccurrenceId} was ended automatically.", id);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(error, "Meeting occurrence {MeetingOccurrenceId} could not be ended automatically.", id);
            }
        }
    }
}
