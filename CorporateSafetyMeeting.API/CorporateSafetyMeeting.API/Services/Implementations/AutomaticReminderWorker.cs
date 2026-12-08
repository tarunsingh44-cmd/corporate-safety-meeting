using CorporateSafetyMeeting.API.Data;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class AutomaticReminderWorker(IServiceScopeFactory scopes, IConfiguration configuration,
    ILogger<AutomaticReminderWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var seconds = Math.Clamp(configuration.GetValue("Reminders:PollSeconds", 30), 1, 300);
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(seconds));
        try
        {
            do
            {
                try
                {
                    using var scope = scopes.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                    var ids = await db.Database.SqlQuery<long>($"""
                        SELECT "Id" AS "Value" FROM "MeetingAutomaticReminder"
                        WHERE "State"='Scheduled' AND "DueOn"<=timezone('UTC',clock_timestamp())
                        ORDER BY "DueOn","Id" LIMIT 25
                        """).ToListAsync(stoppingToken);
                    foreach (var id in ids)
                    {
                        stoppingToken.ThrowIfCancellationRequested();
                        try
                        {
                            using var deliveryScope = scopes.CreateScope();
                            await deliveryScope.ServiceProvider.GetRequiredService<AutomaticReminderDispatcher>().Deliver(id, stoppingToken);
                        }
                        catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                        {
                            logger.LogError(error, "Automatic reminder {ReminderId} failed; its transaction will be retried.", id);
                        }
                    }
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogError(error, "Automatic reminder scan failed; it will be retried.");
                }
            } while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }
}
