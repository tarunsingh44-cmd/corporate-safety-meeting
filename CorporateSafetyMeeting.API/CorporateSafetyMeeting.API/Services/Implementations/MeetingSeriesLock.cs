using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

internal static class MeetingSeriesLock
{
    // Call inside a transaction. Sorting both IDs keeps recurrence reparenting lock order consistent.
    public static Task<List<MeetingSeries>> AcquireAsync(ApplicationDbContext context, long id, long otherId = 0) =>
        context.MeetingSeries.FromSqlInterpolated($"""
            SELECT * FROM "MeetingSeries"
            WHERE "MeetingSeriesId" = {id} OR "MeetingSeriesId" = {otherId}
            ORDER BY "MeetingSeriesId" FOR UPDATE
            """).ToListAsync();
}
