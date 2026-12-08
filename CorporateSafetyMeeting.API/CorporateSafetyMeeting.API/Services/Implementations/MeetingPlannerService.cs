using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Text.RegularExpressions;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// The one-page "Plan a meeting" flow and bulk participant changes. Creating a meeting runs the normal
// series, schedule, recurrence and generation steps (with all their checks) inside one transaction, so a
// failure at any step leaves nothing behind. Everything stays editable on the existing pages afterwards.
public sealed partial class MeetingPlannerService(
    ApplicationDbContext db, MeetingAccess access, IMeetingSeriesService series, IMeetingScheduleService schedules,
    IMeetingRecurrenceService recurrences, IMeetingOccurrenceService occurrences)
{
    public async Task<PlanMeetingResponse> CreateAsync(PlanMeetingRequest request)
    {
        var actor = access.EmployeeId;
        var mode = await db.MeetingModesMasters.AsNoTracking().FirstOrDefaultAsync(x => x.MeetingModeId == request.MeetingModeId && x.IsDeleted == 'N')
            ?? throw new RequestValidationException("Choose an active meeting mode.");
        var plan = new CreateMeetingScheduleRequest
        {
            MeetingSeriesId = 1, StartDate = request.Date, StartTime = request.StartTime, EndTime = request.EndTime,
            TimeZone = string.IsNullOrWhiteSpace(request.TimeZone) ? MeetingLifecycle.DefaultTimeZone : request.TimeZone.Trim(),
            PhysicalLocation = Clean(request.PhysicalLocation),
            OnlineMeetingEnabled = mode.MeetingModeName.Trim().Equals("Physical", StringComparison.OrdinalIgnoreCase) ? 'N' : 'Y'
        };
        var errors = new List<ValidationResult>();
        if (!Validator.TryValidateObject(plan, new ValidationContext(plan), errors, true))
            throw new RequestValidationException(string.Join(" ", errors.Select(error => error.ErrorMessage)));
        var zone = TimeZoneInfo.FindSystemTimeZoneById(plan.EffectiveTimeZone);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, zone));
        if (request.Date < today) throw new RequestValidationException("Choose a first meeting date from today onwards.");
        var firstStart = request.Date.ToDateTime(request.StartTime); var firstEnd = request.Date.ToDateTime(request.EndTime);
        if (zone.IsInvalidTime(firstStart) || zone.IsInvalidTime(firstEnd) || zone.IsAmbiguousTime(firstStart) || zone.IsAmbiguousTime(firstEnd))
            throw new RequestValidationException($"That time is missing or ambiguous in {zone.Id} because of daylight saving. Choose another time.");
        if (request.Repeat is null &&TimeZoneInfo.ConvertTimeToUtc(request.Date.ToDateTime(request.EndTime), zone) <= DateTime.UtcNow)
            throw new RequestValidationException("Choose a meeting time that has not already ended.");
        var host = request.HostEmployeeId;
        var others = request.ParticipantIds.Distinct().Where(id => id != host).ToArray();

        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.SharedAsync(db);
        await SeriesParticipants.RequireActiveEmployees(db, [host, .. others]);
        var hostRole = await SeriesParticipants.RoleId(db, "Host");
        var participantRole = others.Length > 0 ? await SeriesParticipants.RoleId(db, "Participant") : 0;
        var prefix = Prefix(request.MeetingCodePrefix, request.Title);
        var seriesRequest = new CreateMeetingSeriesRequest
        {
            MeetingCodePrefix = prefix, Title = request.Title.Trim(), MeetingTypeId = request.MeetingTypeId, MeetingModeId = request.MeetingModeId,
            Description = Clean(request.Description), IsRecurring = request.Repeat is null ? 'N' : 'Y', IsActive = 'Y', CreatedBy = actor,
            FacilityVersion = request.FacilityVersion
        };
        if (request.FacilityId.HasValue) seriesRequest.FacilityId = request.FacilityId;
        var created = await series.CreateAsync(seriesRequest);
        var seriesId = created.MeetingSeriesId;
        plan.MeetingSeriesId = seriesId;
        await schedules.CreateAsync(plan);
        if (request.Repeat is { } repeat)
            await recurrences.CreateAsync(new CreateMeetingRecurrenceRequest
            {
                MeetingSeriesId = seriesId, RecurrenceFrequencyId = repeat.RecurrenceFrequencyId, RepeatInterval = repeat.RepeatInterval,
                DaysOfWeek = string.IsNullOrWhiteSpace(repeat.DaysOfWeek) ? null : repeat.DaysOfWeek, DayOfMonth = repeat.DayOfMonth,
                MonthOfYear = repeat.MonthOfYear, RecurrenceEndType = repeat.RecurrenceEndType, EndDate = repeat.EndDate,
                TotalOccurrences = repeat.TotalOccurrences
            });

        // The people become the series' default list, so meetings added later (rolling year) include them too.
        var clock = Clock();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingSeriesParticipant" ("MeetingSeriesId","EmployeeId","ParticipantRoleId","IsRequired","CreatedBy","CreatedOn")
            VALUES ({seriesId},{host},{hostRole},'Y',{actor},CAST({clock} AS timestamp without time zone))
            """);
        foreach (var person in others)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "MeetingSeriesParticipant" ("MeetingSeriesId","EmployeeId","ParticipantRoleId","IsRequired","CreatedBy","CreatedOn")
                VALUES ({seriesId},{person},{participantRole},'Y',{actor},CAST({clock} AS timestamp without time zone))
                """);

        var count = await occurrences.GenerateCoreAsync(seriesId, actor);
        if (count == 0)
            throw new RequestValidationException("None of these dates is still ahead. Choose a later start date, or a later end date for the repeat.");
        var meetings = await db.MeetingOccurrences.AsNoTracking().Where(x => x.MeetingSeriesId == seriesId)
            .OrderBy(x => x.ScheduledStartDateTime)
            .Select(x => new PlannedMeeting
            {
                MeetingOccurrenceId = x.MeetingOccurrenceId, MeetingCode = x.MeetingCode,
                ScheduledStartDateTime = x.ScheduledStartDateTime, ScheduledEndDateTime = x.ScheduledEndDateTime
            }).ToListAsync();
        await transaction.CommitAsync();
        return new PlanMeetingResponse
        {
            MeetingSeriesId = seriesId, MeetingCodePrefix = prefix, TimeZone = plan.EffectiveTimeZone, MeetingCount = meetings.Count,
            ParticipantCount = others.Length + 1, RollingYear = request.Repeat?.RecurrenceEndType == "Never",
            First = meetings[0], Last = meetings[^1]
        };
    }

    // ---- Series default participant list ----

    public async Task<SeriesPeoplePage?> SeriesPeopleAsync(long seriesId)
    {
        var item = await db.MeetingSeries.AsNoTracking().FirstOrDefaultAsync(x => x.MeetingSeriesId == seriesId);
        if (item is null) return null;
        await access.RequireSeries(seriesId);
        var people = await db.Database.SqlQuery<SeriesPerson>($"""
            SELECT d."EmployeeId", COALESCE(e."EmployeeName", '') AS "EmployeeName", COALESCE(e."EmployeeCode", '') AS "EmployeeCode",
                   d."ParticipantRoleId", r."RoleName" AS "ParticipantRoleName", d."IsRequired", e."IsDeleted" = 'Y' AS "Archived"
            FROM "MeetingSeriesParticipant" d
            JOIN "Employees" e ON e."EmployeeId" = d."EmployeeId"
            JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = d."ParticipantRoleId"
            WHERE d."MeetingSeriesId" = {seriesId}
            ORDER BY e."EmployeeName", e."EmployeeCode", d."EmployeeId"
            """).ToListAsync();
        return new SeriesPeoplePage
        {
            MeetingSeriesId = seriesId, Title = item.Title, People = people, UpcomingMeetings = (await UpcomingAsync(seriesId)).Count
        };
    }

    public async Task<AddPeopleResult?> AddSeriesPeopleAsync(long seriesId, AddPeopleRequest request)
    {
        var actor = access.EmployeeId;
        var ids = request.EmployeeIds.Distinct().ToArray();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.SharedAsync(db);
        var locked = (await MeetingSeriesLock.AcquireAsync(db, seriesId)).SingleOrDefault();
        if (locked is null) return null;
        await access.RequireSeries(seriesId);
        if (locked.IsActive != 'Y') throw new RequestValidationException("This meeting series is inactive. Reactivate it before changing its default participants.");
        await SeriesParticipants.RequireActiveRole(db, request.ParticipantRoleId);
        await SeriesParticipants.RequireActiveEmployees(db, ids);
        var listed = (await db.Database.SqlQuery<int>($"""
            SELECT "EmployeeId" AS "Value" FROM "MeetingSeriesParticipant" WHERE "MeetingSeriesId" = {seriesId} AND "EmployeeId" = ANY({ids})
            """).ToListAsync()).ToHashSet();
        var clock = Clock(); var required = request.IsRequired.ToString();
        foreach (var id in ids.Where(id => !listed.Contains(id)))
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "MeetingSeriesParticipant" ("MeetingSeriesId","EmployeeId","ParticipantRoleId","IsRequired","CreatedBy","CreatedOn")
                VALUES ({seriesId},{id},{request.ParticipantRoleId},{required},{actor},CAST({clock} AS timestamp without time zone))
                """);
        var result = new AddPeopleResult { AddedToList = ids.Length - listed.Count, AlreadyListed = listed.Count };
        if (request.ApplyToUpcoming)
        {
            var people = ids.Select(id => new SeriesParticipants.Person(id, request.ParticipantRoleId, request.IsRequired)).ToArray();
            foreach (var meetingId in await UpcomingAsync(seriesId))
            {
                if (await MeetingLifecycle.LockAsync(db, meetingId) is null) continue;
                var outcome = await SeriesParticipants.AddAsync(db, meetingId, people, actor, restoreRemoved: true);
                result.Added += outcome.Added; result.Restored += outcome.Restored;
                if (outcome.Added + outcome.Restored > 0) result.MeetingsUpdated++;
            }
        }
        await transaction.CommitAsync();
        return result;
    }

    // Takes a person off the default list. Meetings that already exist keep them.
    public async Task<bool?> RemoveSeriesPersonAsync(long seriesId, int employeeId)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var locked = (await MeetingSeriesLock.AcquireAsync(db, seriesId)).SingleOrDefault();
        if (locked is null) return null;
        await access.RequireSeries(seriesId);
        var removed = await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM "MeetingSeriesParticipant" WHERE "MeetingSeriesId" = {seriesId} AND "EmployeeId" = {employeeId}
            """);
        await transaction.CommitAsync();
        return removed > 0;
    }

    // ---- Several people at once to one meeting ----

    public async Task<AddPeopleResult?> AddMeetingPeopleAsync(long occurrenceId, AddPeopleRequest request)
    {
        var actor = access.EmployeeId;
        var ids = request.EmployeeIds.Distinct().ToArray();
        var seriesId = await db.MeetingOccurrences.AsNoTracking().Where(x => x.MeetingOccurrenceId == occurrenceId)
            .Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync();
        if (seriesId is null) return null;
        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.SharedAsync(db);
        await MeetingSeriesLock.AcquireAsync(db, seriesId.Value); // Same order as generation: series, then meeting.
        if (await MeetingLifecycle.LockAsync(db, occurrenceId) is null) return null;
        await access.RequireOccurrence(occurrenceId, "manage");
        await SeriesParticipants.RequireActiveRole(db, request.ParticipantRoleId);
        await SeriesParticipants.RequireActiveEmployees(db, ids);
        var outcome = await SeriesParticipants.AddAsync(db, occurrenceId,
            ids.Select(id => new SeriesParticipants.Person(id, request.ParticipantRoleId, request.IsRequired)).ToArray(), actor, restoreRemoved: true);
        await transaction.CommitAsync();
        return new AddPeopleResult { Added = outcome.Added, Restored = outcome.Restored, AlreadyListed = outcome.AlreadyListed };
    }

    // Meetings of the series that are still ahead and not started or cancelled.
    private async Task<List<long>> UpcomingAsync(long seriesId)
    {
        var rows = await db.MeetingOccurrences.AsNoTracking().Include(x => x.MeetingStatus)
            .Where(x => x.MeetingSeriesId == seriesId && x.ActualStartDateTime == null && x.CancelledOn == null)
            .OrderBy(x => x.ScheduledStartDateTime).ToListAsync();
        var now = MeetingLifecycle.UtcNow();
        return rows.Where(x => x.MeetingStatus?.StatusName is "Scheduled" or "Draft" && EndsAfter(x, now))
            .Select(x => x.MeetingOccurrenceId).ToList();
    }

    private static bool EndsAfter(Models.MeetingOccurrence meeting, DateTime now)
    {
        try { return MeetingLifecycle.ToUtc(meeting, meeting.ScheduledEndDateTime) > now; }
        catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException or ArgumentException) { return false; }
    }

    // A short code prefix from the title's initials, e.g. "Monthly Safety Committee" -> "MSC".
    internal static string Prefix(string? given, string title)
    {
        if (!string.IsNullOrWhiteSpace(given)) return given.Trim();
        var words = Words().Matches(title.ToUpperInvariant()).Select(m => m.Value).ToList();
        var initials = string.Concat(words.Select(w => w[0]));
        var value = initials.Length >= 2 ? initials : words.FirstOrDefault() ?? "";
        value = value[..Math.Min(value.Length, 6)];
        return value.Length >= 2 ? value : "MTG";
    }

    [GeneratedRegex("[A-Z0-9]+")] private static partial Regex Words();
    private static string Clock() => MeetingLifecycle.UtcNow().ToString("O", CultureInfo.InvariantCulture);
    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
