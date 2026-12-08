using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// Keeps every never-ending recurring series stocked with a rolling year of meetings, so a weekly safety
// meeting does not silently stop twelve months after it was first generated. Runs at most once a day.
// Only series that were generated at least once are extended, and existing dates are never duplicated.
// Disable with Meetings:ExtendRecurringSeries=false.
public sealed class RecurrenceExtender(ApplicationDbContext db, IMeetingOccurrenceService occurrences, IConfiguration configuration,
    ILogger<RecurrenceExtender> logger)
{
    private static DateTime lastRun = DateTime.MinValue;
    private static readonly SemaphoreSlim gate = new(1, 1);

    public async Task<int> ExtendAll(CancellationToken stoppingToken, bool force = false)
    {
        if (!configuration.GetValue("Meetings:ExtendRecurringSeries", true)) return 0;
        if (!await gate.WaitAsync(0, stoppingToken)) return 0;
        try
        {
            if (!force && DateTime.UtcNow - lastRun < TimeSpan.FromHours(24)) return 0;
            lastRun = DateTime.UtcNow;
            var series = await db.MeetingSeries.AsNoTracking()
                .Where(s => s.IsActive == 'Y' && s.IsRecurring == 'Y'
                    && db.MeetingRecurrences.Any(r => r.MeetingSeriesId == s.MeetingSeriesId && r.RecurrenceEndType == "Never")
                    && db.MeetingSchedules.Count(x => x.MeetingSeriesId == s.MeetingSeriesId && x.IsActive == 'Y') == 1
                    && db.MeetingOccurrences.Any(o => o.MeetingSeriesId == s.MeetingSeriesId))
                .Select(s => new { s.MeetingSeriesId, s.CreatedBy }).ToListAsync(stoppingToken);
            var added = 0;
            foreach (var item in series)
            {
                stoppingToken.ThrowIfCancellationRequested();
                try
                {
                    var count = await occurrences.GenerateCoreAsync(item.MeetingSeriesId, item.CreatedBy);
                    if (count > 0) logger.LogInformation("Added {Count} upcoming meetings to never-ending series {MeetingSeriesId}.", count, item.MeetingSeriesId);
                    added += count;
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    db.ChangeTracker.Clear();
                    logger.LogWarning(error, "Recurring series {MeetingSeriesId} could not be extended.", item.MeetingSeriesId);
                }
            }
            return added;
        }
        finally { gate.Release(); }
    }
}
