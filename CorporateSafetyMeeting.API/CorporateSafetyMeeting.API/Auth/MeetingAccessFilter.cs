using CorporateSafetyMeeting.API.Data;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Auth;

// The first gate for meeting records, driven by declarations instead of controller names:
//   * [MeetingScope] on controllers/actions says which route argument identifies which kind of record (see MeetingScope.cs);
//   * request bodies implementing ISeriesScopedRequest / IOccurrenceScopedRequest name the meeting they act on.
// A body that moves a record to another parent is checked against both, so moving cannot bypass ownership.
// Lifecycle and participant services repeat their checks after taking row locks.
public sealed class MeetingAccessFilter(MeetingAccess access, ApplicationDbContext db) : IAsyncActionFilter
{
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        if (access.IsAdministrator) { await next(); return; }
        // Endpoint metadata lists controller attributes before action attributes, so the last one per argument wins.
        var scopes = context.ActionDescriptor.EndpointMetadata.OfType<MeetingScopeAttribute>().GroupBy(s => s.Argument).Select(g => g.Last());
        foreach (var scope in scopes)
            if (context.ActionArguments.TryGetValue(scope.Argument, out var value) && value is long id)
                await Check(scope, id);
        foreach (var body in context.ActionArguments.Values)
        {
            if (body is ISeriesScopedRequest series) await access.RequireSeries(series.MeetingSeriesId);
            if (body is IOccurrenceScopedRequest meeting) await access.RequireOccurrence(meeting.MeetingOccurrenceId, meeting.AccessOperation);
        }
        await next();
    }

    private async Task Check(MeetingScopeAttribute scope, long id)
    {
        switch (scope.Resource)
        {
            case MeetingResource.Series:
                await access.RequireSeries(id); break;
            case MeetingResource.Schedule:
                await access.RequireSeries(await db.MeetingSchedules.Where(x => x.MeetingScheduleId == id).Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync()
                    ?? throw new MeetingAccessException(404)); break;
            case MeetingResource.Recurrence:
                await access.RequireSeries(await db.MeetingRecurrences.Where(x => x.MeetingRecurrenceId == id).Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync()
                    ?? throw new MeetingAccessException(404)); break;
            case MeetingResource.Participant:
                await access.RequireOccurrence(await db.MeetingParticipants.Where(x => x.MeetingParticipantId == id).Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync()
                    ?? throw new MeetingAccessException(404), scope.Operation); break;
            case MeetingResource.Occurrence:
                await access.RequireOccurrence(id, scope.Operation); break;
        }
    }
}
