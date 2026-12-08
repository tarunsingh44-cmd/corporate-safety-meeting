namespace CorporateSafetyMeeting.API.Services.Implementations;
public sealed class MeetingEmailWorker(IServiceScopeFactory scopes, ILogger<MeetingEmailWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    for (var i = 0; i < 10 && !stoppingToken.IsCancellationRequested; i++)
                    {
                        using var scope = scopes.CreateScope();
                        if (!await scope.ServiceProvider.GetRequiredService<MeetingEmailService>().DispatchNext(stoppingToken)) break;
                    }
                }
                catch (Exception e) when (!stoppingToken.IsCancellationRequested) { logger.LogWarning("Email processing could not finish ({ErrorType}); pending work will be retried.", e.GetType().Name); }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }
}
