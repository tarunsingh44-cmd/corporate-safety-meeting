using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using CorporateSafetyMeeting.API.Common;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Text.Json;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public class MeetingOccurrenceService(ApplicationDbContext context, CorporateSafetyMeeting.API.Auth.MeetingAccess access) : IMeetingOccurrenceService
{
    private readonly ApplicationDbContext _context = context;

    public async Task<List<MeetingOccurrenceResponse>> GetAllAsync()
    {
        var visible = access.VisibleOccurrences();
        var meetings = (await _context.MeetingOccurrences.AsNoTracking().Where(x => visible.Contains(x.MeetingOccurrenceId))
            .Include(x => x.MeetingSeries).Include(x => x.MeetingStatus).OrderByDescending(x => x.CreatedOn).ToListAsync()).Select(Response).ToList();
        await access.ApplyPermissions(meetings); return meetings;
    }

    // One page of the Overview, filtered, counted and sorted in the database instead of sending every meeting.
    public async Task<MeetingOverviewPage> OverviewAsync(MeetingOverviewQuery query)
    {
        if (query.From is { } f && query.To is { } t && f > t) throw new RequestValidationException("The From date must be on or before the To date.");
        var serverToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(MeetingLifecycle.DefaultTimeZone)));
        var today = query.Today is { } asked && Math.Abs(asked.DayNumber - serverToday.DayNumber) <= 1 ? asked : serverToday;
        var weekEnd = today.AddDays(6);
        var visible = access.VisibleOccurrences();
        var all = _context.MeetingOccurrences.AsNoTracking().Where(x => visible.Contains(x.MeetingOccurrenceId));

        // Overdue depends on each meeting's time zone and start window, so it is decided in code, but only for the
        // few unstarted meetings that could qualify.
        var overdueCandidates = await all.Include(x => x.MeetingStatus).Where(x => (x.MeetingStatus!.StatusName == "Scheduled" || x.MeetingStatus.StatusName == "Draft")
            && x.ActualStartDateTime == null && x.OccurrenceDate <= today.AddDays(2)).ToListAsync();
        var overdue = overdueCandidates.Where(MeetingLifecycle.IsOverdue).Select(x => x.MeetingOccurrenceId).ToList();

        var counts = new MeetingOverviewCounts(
            await all.CountAsync(x => x.OccurrenceDate == today),
            await all.CountAsync(x => x.OccurrenceDate >= today && x.OccurrenceDate <= weekEnd),
            await all.CountAsync(x => x.OccurrenceDate >= today || x.MeetingStatus!.StatusName == "Active"),
            await all.CountAsync(x => x.MeetingStatus!.StatusName == "Active"),
            overdue.Count,
            await all.CountAsync(x => x.OccurrenceDate < today),
            await all.CountAsync());

        var filtered = query.View switch
        {
            "today" => all.Where(x => x.OccurrenceDate == today),
            "week" => all.Where(x => x.OccurrenceDate >= today && x.OccurrenceDate <= weekEnd),
            "upcoming" => all.Where(x => x.OccurrenceDate >= today || x.MeetingStatus!.StatusName == "Active"),
            "active" => all.Where(x => x.MeetingStatus!.StatusName == "Active"),
            "overdue" => all.Where(x => overdue.Contains(x.MeetingOccurrenceId)),
            "past" => all.Where(x => x.OccurrenceDate < today),
            _ => all
        };
        if (query.Status is { } status) filtered = filtered.Where(x => x.MeetingStatus!.StatusName == status);
        if (query.From is { } from) filtered = filtered.Where(x => x.OccurrenceDate >= from);
        if (query.To is { } to) filtered = filtered.Where(x => x.OccurrenceDate <= to);
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var pattern = "%" + query.Search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            filtered = filtered.Where(x => EF.Functions.ILike(x.MeetingCode, pattern, "\\") || EF.Functions.ILike(x.MeetingSeries!.Title, pattern, "\\")
                || (x.PhysicalLocation != null && EF.Functions.ILike(x.PhysicalLocation, pattern, "\\")));
        }

        var total = await filtered.CountAsync();
        var page = Math.Min(query.Page, Math.Max(1, (total + query.PageSize - 1) / query.PageSize));
        // Past: newest first. Otherwise: in progress, then today and later (soonest first), then earlier (newest first).
        var ordered = query.View == "past"
            ? filtered.OrderByDescending(x => x.OccurrenceDate).ThenByDescending(x => x.ScheduledStartDateTime)
            : filtered.OrderBy(x => x.MeetingStatus!.StatusName == "Active" ? 0 : x.OccurrenceDate >= today ? 1 : 2)
                .ThenBy(x => x.OccurrenceDate >= today ? x.OccurrenceDate : DateOnly.MaxValue)
                .ThenByDescending(x => x.OccurrenceDate < today ? x.OccurrenceDate : DateOnly.MinValue)
                .ThenBy(x => x.ScheduledStartDateTime);
        var items = (await ordered.ThenBy(x => x.MeetingOccurrenceId).Skip((page - 1) * query.PageSize).Take(query.PageSize)
            .Include(x => x.MeetingSeries).Include(x => x.MeetingStatus).ToListAsync()).Select(Response).ToList();

        // The meeting shown at the top: one in progress, else the next scheduled one that can still start.
        var next = await all.Include(x => x.MeetingSeries).Include(x => x.MeetingStatus)
            .Where(x => x.MeetingStatus!.StatusName == "Active" || (x.MeetingStatus.StatusName == "Scheduled" && x.OccurrenceDate >= today && x.ActualStartDateTime == null))
            .OrderBy(x => x.MeetingStatus!.StatusName == "Active" ? 0 : 1).ThenBy(x => x.OccurrenceDate).ThenBy(x => x.ScheduledStartDateTime).ThenBy(x => x.MeetingOccurrenceId)
            .Take(20).ToListAsync();
        var featured = next.Where(x => x.MeetingStatus?.StatusName == "Active" || !MeetingLifecycle.IsOverdue(x)).Select(Response).FirstOrDefault();

        await access.ApplyPermissions(featured is null ? items : [.. items, featured]);
        return new MeetingOverviewPage(today, query.View, counts, featured, items, total, page, query.PageSize);
    }

    public async Task<MeetingOccurrenceResponse?> GetByIdAsync(long id)
    {
        var meeting = await _context.MeetingOccurrences.AsNoTracking().Include(x => x.MeetingSeries).Include(x => x.MeetingStatus)
            .SingleOrDefaultAsync(x => x.MeetingOccurrenceId == id);
        if (meeting is null) return null;
        await access.RequireOccurrence(id);
        var response = Response(meeting); await access.ApplyPermissions([response]); return response;
    }

    private static MeetingOccurrenceResponse Response(MeetingOccurrence meeting) => new() {
        MeetingOccurrenceId = meeting.MeetingOccurrenceId, MeetingSeriesId = meeting.MeetingSeriesId, TimeZone = meeting.TimeZone,
        MeetingCode = meeting.MeetingCode, MeetingTitle = meeting.MeetingSeries?.Title ?? "",
        FacilityId=meeting.FacilityId,FacilityPath=meeting.FacilityPath,FacilityAncestorIds=meeting.FacilityAncestorIds,
        OccurrenceDate = meeting.OccurrenceDate, ScheduledStartDateTime = meeting.ScheduledStartDateTime,
        ScheduledEndDateTime = meeting.ScheduledEndDateTime, ActualStartDateTime = meeting.ActualStartDateTime,
        ActualEndDateTime = meeting.ActualEndDateTime, MeetingStatusId = meeting.MeetingStatusId,
        StatusName = meeting.MeetingStatus?.StatusName, MeetingLink = meeting.MeetingLink, PhysicalLocation = meeting.PhysicalLocation,
        CreatedBy = meeting.CreatedBy, CreatedOn = meeting.CreatedOn, ModifiedBy = meeting.ModifiedBy,
        ModifiedOn = meeting.ModifiedOn, CancelledBy = meeting.CancelledBy, CancelledOn = meeting.CancelledOn,
        CancellationReason = meeting.CancellationReason, AllowedActions = MeetingLifecycle.AllowedActions(meeting),
        IsOverdue = MeetingLifecycle.IsOverdue(meeting),
        StartAvailableFromUtc = Utc(MeetingLifecycle.StartWindow(meeting)?.OpensUtc), StartAvailableUntilUtc = Utc(MeetingLifecycle.StartWindow(meeting)?.ClosesUtc)
    };
    private static DateTime? Utc(DateTime? value) => value is { } v ? DateTime.SpecifyKind(v, DateTimeKind.Utc) : null;

    public async Task<MeetingOccurrenceResponse> CreateAsync(CreateMeetingOccurrenceRequest request)
    {
        await access.RequireSeries(request.MeetingSeriesId);
        ValidatePlan(request);
        await using var transaction = await _context.Database.BeginTransactionAsync();
        await WriteLocks.SharedAsync(_context);
        var series = (await MeetingSeriesLock.AcquireAsync(_context, request.MeetingSeriesId)).SingleOrDefault();
        if (series?.IsActive != 'Y') throw new RequestValidationException("Select an active meeting series.");
        var status = await _context.MeetingStatuses.SingleOrDefaultAsync(x => x.MeetingStatusId == request.MeetingStatusId && x.IsDeleted == 'N');
        if (status is null || status.StatusName is not ("Draft" or "Scheduled"))
            throw new RequestValidationException("New occurrences must use an active Draft or Scheduled status. Use lifecycle actions after creation.");
        await ValidateActor(request.CreatedBy);
        await RequireAvailableDate(request.MeetingSeriesId, request.OccurrenceDate);
        // Explicit zone, else the series' only active schedule zone, else the application default.
        var seriesZones = await _context.MeetingSchedules.AsNoTracking().Where(x => x.MeetingSeriesId == request.MeetingSeriesId && x.IsActive == 'Y' && x.TimeZone != null)
            .Select(x => x.TimeZone!).Distinct().ToListAsync();
        var timeZone = MeetingLifecycle.NormalizeTimeZone(request.TimeZone ?? (seriesZones.Count == 1 ? seriesZones[0] : null));
        var meeting = new MeetingOccurrence {
            MeetingSeriesId = request.MeetingSeriesId, MeetingCode = request.MeetingCode.Trim(), OccurrenceDate = request.OccurrenceDate,
            ScheduledStartDateTime = request.ScheduledStartDateTime, ScheduledEndDateTime = request.ScheduledEndDateTime,
            MeetingStatusId = request.MeetingStatusId, MeetingLink = Clean(request.MeetingLink), PhysicalLocation = Clean(request.PhysicalLocation),
            TimeZone = timeZone, CreatedBy = request.CreatedBy, CreatedOn = MeetingLifecycle.UtcNow()
        };
        FacilityIntegrationService.Apply(meeting,await FacilityIntegrationService.Snapshot(_context,series.FacilityId));
        _context.MeetingOccurrences.Add(meeting);
        await _context.SaveChangesAsync(); await transaction.CommitAsync();
        return (await GetByIdAsync(meeting.MeetingOccurrenceId))!;
    }

    public async Task<bool> UpdateAsync(long id, CreateMeetingOccurrenceRequest request)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync();
        var meeting = await LockForPlanning(id);
        if (meeting is null) return false;
        await access.RequireOccurrence(id, "manage");
        MeetingLifecycle.RequireAction(meeting, "reschedule");
        if (request.MeetingStatusId != meeting.MeetingStatusId)
            throw new RequestConflictException("Use lifecycle actions to change meeting status.");
        if (request.MeetingSeriesId != meeting.MeetingSeriesId || request.MeetingCode.Trim() != meeting.MeetingCode)
            throw new RequestConflictException("The meeting series and meeting code cannot be changed on an existing occurrence.");
        ValidatePlan(request); await ValidateActor(request.CreatedBy); await RequireNoParticipation(meeting.MeetingOccurrenceId);
        await RequireAvailableDate(meeting.MeetingSeriesId, request.OccurrenceDate, id, meeting.OccurrenceDate);
        var before = Snapshot(meeting);
        var changedSchedule = meeting.ScheduledStartDateTime != request.ScheduledStartDateTime || meeting.ScheduledEndDateTime != request.ScheduledEndDateTime;
        var changedDetails = changedSchedule || meeting.PhysicalLocation != Clean(request.PhysicalLocation) || meeting.MeetingLink != Clean(request.MeetingLink);
        meeting.OccurrenceDate = request.OccurrenceDate;
        meeting.ScheduledStartDateTime = request.ScheduledStartDateTime; meeting.ScheduledEndDateTime = request.ScheduledEndDateTime;
        meeting.MeetingLink = Clean(request.MeetingLink); meeting.PhysicalLocation = Clean(request.PhysicalLocation);
        var now = MeetingLifecycle.UtcNow(); meeting.ModifiedBy = request.CreatedBy; meeting.ModifiedOn = now;
        await _context.SaveChangesAsync();
        await Audit(meeting, before, changedSchedule ? "Rescheduled" : "Edited", request.CreatedBy, now);
        if (changedDetails) await MeetingNotificationWriter.NotifyChange(_context,id,"Changed",request.CreatedBy);
        await transaction.CommitAsync(); return true;
    }

    public async Task<bool> DeleteAsync(long id)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync();
        var meeting = await LockForPlanning(id);
        if (meeting is null) return false;
        await access.RequireOccurrence(id, "manage");
        if (meeting.MeetingStatus?.StatusName != "Draft")
            throw new RequestConflictException("Only unused Draft occurrences can be deleted. Cancel a scheduled meeting to preserve its history.");
        MeetingLifecycle.RequireAction(meeting, "cancel");
        // Existing foreign keys also prevent deletion when any dependent record/history exists.
        _context.MeetingOccurrences.Remove(meeting);
        await _context.SaveChangesAsync(); await transaction.CommitAsync(); return true;
    }

        public async Task<int> GenerateOccurrencesAsync(long meetingSeriesId, int createdBy, long? meetingScheduleId = null)
        {
            await access.RequireSeries(meetingSeriesId);
            return await GenerateCoreAsync(meetingSeriesId, createdBy, meetingScheduleId);
        }

        // Without the per-user access check: also used by RecurrenceExtender to keep never-ending series topped up.
        public async Task<int> GenerateCoreAsync(long meetingSeriesId, int createdBy, long? meetingScheduleId = null)
        {
            await using var transaction = await AmbientTransaction.BeginAsync(_context);
            await WriteLocks.SharedAsync(_context);
            var series = (await MeetingSeriesLock.AcquireAsync(_context, meetingSeriesId))
                .SingleOrDefault(x => x.MeetingSeriesId == meetingSeriesId);
            if (series is null || series.IsActive != 'Y')
                throw new RequestValidationException("Select an active meeting series.");
            var type = await _context.MeetingTypes.AsNoTracking()
                .FirstOrDefaultAsync(x => x.MeetingTypeId == series.MeetingTypeId && x.IsDeleted == 'N');
            if (type is null) throw new RequestValidationException("The meeting series must have an active meeting type.");
            if (!await _context.Database.SqlQuery<int>($"""
                SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId" = {createdBy} AND "IsDeleted" = 'N'
                """).AnyAsync())
                throw new RequestValidationException("CreatedBy must identify an active employee.");

            // Lock selected schedule rows against edits/deactivation until this batch commits.
            var scheduleQuery = meetingScheduleId.HasValue
                ? _context.MeetingSchedules.FromSqlInterpolated($"""
                    SELECT * FROM "MeetingSchedule" WHERE "MeetingSeriesId" = {meetingSeriesId}
                    AND "MeetingScheduleId" = {meetingScheduleId.Value} AND "IsActive" = 'Y' FOR SHARE
                    """)
                : _context.MeetingSchedules.FromSqlInterpolated($"""
                    SELECT * FROM "MeetingSchedule" WHERE "MeetingSeriesId" = {meetingSeriesId}
                    AND "IsActive" = 'Y' FOR SHARE
                    """);
            var schedules = await scheduleQuery.AsNoTracking().ToListAsync();
            if (schedules.Count == 0) throw new RequestValidationException("Select an active schedule belonging to this series.");
            if (schedules.Count != 1)
                throw new RequestConflictException("This series has multiple active schedules. Supply meetingScheduleId to select one.");
            var schedule = schedules[0];
            var scheduleRequest = new CreateMeetingScheduleRequest
            {
                MeetingSeriesId = meetingSeriesId, StartDate = schedule.StartDate, StartTime = schedule.StartTime,
                EndTime = schedule.EndTime, TimeZone = schedule.TimeZone, PhysicalLocation = schedule.PhysicalLocation,
                OnlineMeetingEnabled = schedule.OnlineMeetingEnabled
            };
            var scheduleErrors = new List<ValidationResult>();
            if (!Validator.TryValidateObject(scheduleRequest, new ValidationContext(scheduleRequest), scheduleErrors, true))
                throw new RequestValidationException(string.Join(" ", scheduleErrors.Select(error => error.ErrorMessage)));
            var timeZone = TimeZoneInfo.FindSystemTimeZoneById(scheduleRequest.EffectiveTimeZone);

            List<DateOnly> dates;
            if (series.IsRecurring == 'Y')
            {
                if (type.IsRecurringAllowed != 'Y')
                    throw new RequestValidationException("The meeting type does not allow recurrence.");
                var recurrences = await _context.MeetingRecurrences.AsNoTracking().Include(x => x.RecurrenceFrequency)
                    .Where(x => x.MeetingSeriesId == meetingSeriesId).ToListAsync();
                if (recurrences.Count == 0) throw new RequestValidationException("Configure recurrence before generating this recurring series.");
                if (recurrences.Count != 1) throw new RequestConflictException("This series has multiple recurrence configurations. Resolve them before generating.");
                var recurrence = recurrences[0];
                if (recurrence.RecurrenceFrequency is null || recurrence.RecurrenceFrequency.IsDeleted != 'N')
                    throw new RequestValidationException("Select an active recurrence frequency.");
                // "Never" series cover a rolling year from today in the schedule's zone, not from the schedule start.
                var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, timeZone));
                dates = RecurrenceRules.Dates(schedule.StartDate, RecurrenceRules.FromEntity(recurrence),
                    recurrence.RecurrenceFrequency.FrequencyName, today);
            }
            else
            {
                dates = [schedule.StartDate];
            }

            var scheduledStatusId = await GetScheduledStatusIdAsync();
            var prefix = series.MeetingCodePrefix.Trim();
            if (prefix.Length is 0 or > 20) throw new RequestValidationException("The meeting series needs a valid code prefix.");

            var existingDates = (await _context.MeetingOccurrences.Where(x => x.MeetingSeriesId == meetingSeriesId)
                .Select(x => x.OccurrenceDate).ToListAsync()).ToHashSet();
            // Moving an occurrence must not cause the next generation to recreate its original slot.
            existingDates.UnionWith(await HistoricalDates(meetingSeriesId));
            var occurrences = new List<MeetingOccurrence>();
            foreach (var date in dates)
            {
                // Existing dates occupy their intended slots, including cancelled/completed meetings.
                if (existingDates.Contains(date)) continue;
                var start = date.ToDateTime(schedule.StartTime, DateTimeKind.Unspecified);
                var finish = date.ToDateTime(schedule.EndTime, DateTimeKind.Unspecified);
                if (timeZone.IsInvalidTime(start) || timeZone.IsInvalidTime(finish) ||
                    timeZone.IsAmbiguousTime(start) || timeZone.IsAmbiguousTime(finish))
                    throw new RequestValidationException($"The scheduled time on {date:yyyy-MM-dd} is missing or ambiguous in {timeZone.Id} because of daylight saving. Choose another time.");
                // Never create meetings whose time has already passed.
                if (MeetingLifecycle.SkipPastOccurrences && TimeZoneInfo.ConvertTimeToUtc(finish, timeZone) <= DateTime.UtcNow) continue;

                occurrences.Add(new MeetingOccurrence
                {
                    MeetingSeriesId = meetingSeriesId,
                    // Provisional codes stay inside this transaction until actual identity values are available.
                    MeetingCode = Guid.NewGuid().ToString("N")[..30],
                    OccurrenceDate = date, ScheduledStartDateTime = start, ScheduledEndDateTime = finish, TimeZone = scheduleRequest.EffectiveTimeZone,
                    MeetingStatusId = scheduledStatusId, PhysicalLocation = schedule.PhysicalLocation, CreatedBy = createdBy, CreatedOn = MeetingLifecycle.UtcNow()
                });
            }

            if (occurrences.Count > 0)
            {
                var facility=await FacilityIntegrationService.Snapshot(_context,series.FacilityId);
                foreach(var occurrence in occurrences)FacilityIntegrationService.Apply(occurrence,facility);
                _context.MeetingOccurrences.AddRange(occurrences);
                await _context.SaveChangesAsync();
                foreach (var occurrence in occurrences)
                {
                    var number = occurrence.MeetingOccurrenceId.ToString("D6", CultureInfo.InvariantCulture);
                    var codePrefix = prefix[..Math.Min(prefix.Length, 30 - number.Length - 1)];
                    occurrence.MeetingCode = $"{codePrefix}-{number}";
                }
                await _context.SaveChangesAsync();
                // People on the series' default list are invited to every new meeting, including ones added later.
                await SeriesParticipants.AddDefaultsAsync(_context, meetingSeriesId, occurrences.Select(x => x.MeetingOccurrenceId).ToArray(), createdBy);
            }
            await transaction.CommitAsync();
            return occurrences.Count;
        }


    private Task<int> GetScheduledStatusIdAsync() => StatusId("Scheduled");
    private async Task<int> StatusId(string name)
    {
        var ids = await _context.MeetingStatuses.AsNoTracking().Where(x => x.StatusName == name && x.IsDeleted == 'N')
            .Select(x => x.MeetingStatusId).ToListAsync();
        if (ids.Count != 1) throw new RequestValidationException($"Configure exactly one active {name} meeting status.");
        return ids[0];
    }

    private static void ValidateLocalScheduleTimes(DateTime start, DateTime end)
    {
        if (start.Kind != DateTimeKind.Unspecified || end.Kind != DateTimeKind.Unspecified)
            throw new RequestValidationException("Scheduled times must be local clock values without Z or a UTC offset.");
        if (start == DateTime.MinValue || end == DateTime.MaxValue || end <= start)
            throw new RequestValidationException("End time must be later than start time, and both times must be supplied.");
    }

    private static void ValidatePlan(CreateMeetingOccurrenceRequest request)
    {
        ValidateLocalScheduleTimes(request.ScheduledStartDateTime, request.ScheduledEndDateTime);
        if (request.OccurrenceDate != DateOnly.FromDateTime(request.ScheduledStartDateTime))
            throw new RequestValidationException("Occurrence date must match the scheduled start date.");
        if (string.IsNullOrWhiteSpace(request.MeetingCode) || request.MeetingCode.Length > 30)
            throw new RequestValidationException("Meeting code is required and cannot exceed 30 characters.");
        if (request.PhysicalLocation?.Length > 300 || request.MeetingLink?.Length > 1000)
            throw new RequestValidationException("Location cannot exceed 300 characters and meeting link cannot exceed 1000 characters.");
    }

    // Plan changes take the same parent-series lock as generation before the occurrence lock.
    private async Task<MeetingOccurrence?> LockForPlanning(long id)
    {
        var seriesId = await _context.MeetingOccurrences.AsNoTracking().Where(x => x.MeetingOccurrenceId == id)
            .Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync();
        if (!seriesId.HasValue) return null;
        await MeetingSeriesLock.AcquireAsync(_context, seriesId.Value);
        return await MeetingLifecycle.LockAsync(_context, id);
    }

    private async Task ValidateActor(int actor)
    {
        if (!await _context.Database.SqlQuery<int>($"""
            SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId" = {actor} AND "IsDeleted" = 'N'
            """).AnyAsync()) throw new RequestValidationException("The recording employee is unavailable. Sign in again.");
    }

    private async Task RequireNoParticipation(long id)
    {
        if (await _context.MeetingAttendances.AnyAsync(x => x.MeetingOccurrenceId == id && (x.JoinTime != null || x.LeaveTime != null)) ||
            await _context.MeetingParticipants.AnyAsync(x => x.MeetingOccurrenceId == id && (x.JoinTime != null || x.LeaveTime != null)))
            throw new RequestConflictException("This meeting already has recorded participation. Resolve the inconsistent history before changing its lifecycle.");
    }

    private async Task RequireAvailableDate(long seriesId, DateOnly date, long id = 0, DateOnly? oldDate = null)
    {
        if (date == oldDate) return; // Preserve legacy same-date records when the date itself is unchanged.
        if (await _context.MeetingOccurrences.AnyAsync(x => x.MeetingSeriesId == seriesId && x.OccurrenceDate == date && x.MeetingOccurrenceId != id) ||
            (await HistoricalDates(seriesId, id)).Contains(date))
            throw new RequestConflictException("Another occurrence in this series already occupies that date, including cancelled meetings and previously rescheduled dates.");
    }

    private async Task<HashSet<DateOnly>> HistoricalDates(long seriesId, long exceptId = 0)
    {
        var values = await _context.Database.SqlQuery<string>($"""
            SELECT DISTINCT a."OldValue"->>'OccurrenceDate' AS "Value"
            FROM "MeetingAuditLog" a JOIN "MeetingOccurrence" m ON m."MeetingOccurrenceId" = a."MeetingOccurrenceId"
            WHERE m."MeetingSeriesId" = {seriesId} AND m."MeetingOccurrenceId" <> {exceptId}
                AND a."EntityName" = 'MeetingOccurrence' AND a."ActionType" = 'Rescheduled'
                AND a."OldValue"->>'OccurrenceDate' IS NOT NULL
            """).ToListAsync();
        var dates = new HashSet<DateOnly>();
        foreach (var value in values)
            if (DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)) dates.Add(date);
        return dates;
    }

    public async Task<bool> StartMeetingAsync(StartMeetingRequest request, int actor)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync();
        var meeting = await LockForPlanning(request.MeetingOccurrenceId);
        if (meeting is null) return false;
        await access.RequireOccurrence(request.MeetingOccurrenceId, "start");
        MeetingLifecycle.RequireAction(meeting, "start"); await ValidateActor(actor); await RequireNoParticipation(meeting.MeetingOccurrenceId);
        var before = Snapshot(meeting); var now = MeetingLifecycle.UtcNow();
        meeting.MeetingStatusId = await StatusId("Active"); meeting.ActualStartDateTime = now;
        meeting.ModifiedBy = actor; meeting.ModifiedOn = now;
        await _context.SaveChangesAsync(); await Audit(meeting, before, "Started", actor, now);
        await transaction.CommitAsync(); return true;
    }

    public async Task<bool> EndMeetingAsync(EndMeetingRequest request, int actor)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync();
        var meeting = await MeetingLifecycle.LockAsync(_context, request.MeetingOccurrenceId);
        if (meeting is null) return false;
        await access.RequireOccurrence(request.MeetingOccurrenceId, "end");
        MeetingLifecycle.RequireActive(meeting); await ValidateActor(actor);
        await EndLocked(meeting, actor, null);
        await transaction.CommitAsync(); return true;
    }

    // Shared by the End button and the automatic end below: closes open attendance and records the audit entry.
    private async Task EndLocked(MeetingOccurrence meeting, int actor, string? reason)
    {
        var before = Snapshot(meeting); var now = MeetingLifecycle.UtcNow();
        var attendees = await _context.MeetingAttendances.Where(x => x.MeetingOccurrenceId == meeting.MeetingOccurrenceId && x.JoinTime != null && x.LeaveTime == null).ToListAsync();
        if (attendees.Any(x => x.JoinTime > now))
            throw new RequestConflictException("An open attendance record has a future join time. Correct it before ending this meeting.");
        meeting.MeetingStatusId = await StatusId("Completed"); meeting.ActualEndDateTime = now;
        meeting.ModifiedBy = actor; meeting.ModifiedOn = now;
        foreach (var attendee in attendees)
        {
            await RoomAttendance.Close(_context, attendee, now, "MeetingEnded");
        }
        await _context.SaveChangesAsync();
        var closed = $"Closed {attendees.Count} open attendance record{(attendees.Count == 1 ? "" : "s")}.";
        await Audit(meeting, before, "Ended", actor, now, reason is null ? closed : reason + " " + closed);
    }

    // Ends a meeting the host forgot to end: still in progress a grace period after its scheduled end, with nobody in the room.
    // Recorded as ended by the series owner, with an explicit audit remark. Returns false when nothing was changed.
    public async Task<bool> AutoEndAsync(long id, TimeSpan grace)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync();
        var meeting = await MeetingLifecycle.LockAsync(_context, id);
        if (meeting is null || !MeetingLifecycle.AllowedActions(meeting).Contains("end")) return false;
        DateTime due;
        try { due = MeetingLifecycle.ToUtc(meeting, meeting.ScheduledEndDateTime) + grace; }
        catch (Exception error) when (error is TimeZoneNotFoundException or InvalidTimeZoneException or ArgumentException) { return false; }
        var now = MeetingLifecycle.UtcNow();
        if (now < due) return false;
        var live = now.AddSeconds(-90);
        if (await _context.RoomPresences.AnyAsync(x => x.MeetingOccurrenceId == id && x.LastSeenOn > live) ||
            await _context.GuestRoomPresences.AnyAsync(x => x.MeetingOccurrenceId == id && x.LastSeenOn > live)) return false;
        MeetingLifecycle.RequireActive(meeting);
        await EndLocked(meeting, meeting.MeetingSeries!.CreatedBy,
            $"Ended automatically: still in progress {grace.TotalHours:0.#} hours after the scheduled end, with nobody in the room.");
        await transaction.CommitAsync(); return true;
    }

    // Moves upcoming, unstarted meetings that still follow a schedule's old time, location and zone to its new
    // values, with the same audit entry and change notice as a manual reschedule. Meetings that were rescheduled
    // individually, started, cancelled or have already ended are left alone. Call inside the caller's transaction.
    public async Task<int> ApplyScheduleChangeAsync(MeetingSchedule before, MeetingSchedule after, int actor)
    {
        var oldZone = MeetingLifecycle.NormalizeTimeZone(before.TimeZone); var newZone = MeetingLifecycle.NormalizeTimeZone(after.TimeZone);
        if (before.StartTime == after.StartTime && before.EndTime == after.EndTime && before.PhysicalLocation == after.PhysicalLocation && oldZone == newZone) return 0;
        var ids = await _context.MeetingOccurrences.AsNoTracking()
            .Where(x => x.MeetingSeriesId == after.MeetingSeriesId && x.ActualStartDateTime == null && x.CancelledOn == null)
            .OrderBy(x => x.OccurrenceDate).Select(x => x.MeetingOccurrenceId).ToListAsync();
        var zone = TimeZoneInfo.FindSystemTimeZoneById(newZone); var moved = 0;
        foreach (var id in ids)
        {
            var meeting = await MeetingLifecycle.LockAsync(_context, id);
            if (meeting is null || !MeetingLifecycle.AllowedActions(meeting).Contains("reschedule")) continue;
            if (TimeOnly.FromDateTime(meeting.ScheduledStartDateTime) != before.StartTime || TimeOnly.FromDateTime(meeting.ScheduledEndDateTime) != before.EndTime ||
                meeting.PhysicalLocation != before.PhysicalLocation || meeting.TimeZone != oldZone) continue;
            if (MeetingLifecycle.ToUtc(meeting, meeting.ScheduledEndDateTime) <= MeetingLifecycle.UtcNow()) continue;
            var start = meeting.OccurrenceDate.ToDateTime(after.StartTime, DateTimeKind.Unspecified);
            var end = meeting.OccurrenceDate.ToDateTime(after.EndTime, DateTimeKind.Unspecified);
            if (zone.IsInvalidTime(start) || zone.IsInvalidTime(end) || zone.IsAmbiguousTime(start) || zone.IsAmbiguousTime(end))
                throw new RequestValidationException($"The new time is missing or ambiguous on {meeting.OccurrenceDate:yyyy-MM-dd} in {newZone} because of daylight saving. Choose another time.");
            var snapshot = Snapshot(meeting); var now = MeetingLifecycle.UtcNow();
            meeting.ScheduledStartDateTime = start; meeting.ScheduledEndDateTime = end; meeting.PhysicalLocation = after.PhysicalLocation;
            meeting.TimeZone = newZone; meeting.ModifiedBy = actor; meeting.ModifiedOn = now;
            await _context.SaveChangesAsync();
            await Audit(meeting, snapshot, "Rescheduled", actor, now, "Moved with its schedule.");
            await MeetingNotificationWriter.NotifyChange(_context, id, "Changed", actor);
            moved++;
        }
        return moved;
    }

    public async Task<bool> CancelMeetingAsync(CancelMeetingRequest request, int actor)
    {
        if (string.IsNullOrWhiteSpace(request.CancellationReason) || request.CancellationReason.Length > 500)
            throw new RequestValidationException("A cancellation reason of 1 to 500 characters is required.");
        await using var transaction = await _context.Database.BeginTransactionAsync();
        var meeting = await MeetingLifecycle.LockAsync(_context, request.MeetingOccurrenceId);
        if (meeting is null) return false;
        await access.RequireOccurrence(request.MeetingOccurrenceId, "manage");
        MeetingLifecycle.RequireAction(meeting, "cancel"); await ValidateActor(actor); await RequireNoParticipation(meeting.MeetingOccurrenceId);
        var before = Snapshot(meeting); var now = MeetingLifecycle.UtcNow();
        meeting.MeetingStatusId = await StatusId("Cancelled"); meeting.CancelledBy = actor; meeting.CancelledOn = now;
        meeting.CancellationReason = request.CancellationReason.Trim(); meeting.ModifiedBy = actor; meeting.ModifiedOn = now;
        await _context.SaveChangesAsync(); await Audit(meeting, before, "Cancelled", actor, now, meeting.CancellationReason);
        await MeetingNotificationWriter.NotifyChange(_context,meeting.MeetingOccurrenceId,"Cancelled",actor,meeting.CancellationReason);
        await transaction.CommitAsync(); return true;
    }

    public async Task<bool> RescheduleMeetingAsync(RescheduleMeetingRequest request, int actor)
    {
        ValidateLocalScheduleTimes(request.ScheduledStartDateTime, request.ScheduledEndDateTime);
        if (request.PhysicalLocation?.Length > 300) throw new RequestValidationException("Location cannot exceed 300 characters.");
        await using var transaction = await _context.Database.BeginTransactionAsync();
        var meeting = await LockForPlanning(request.MeetingOccurrenceId);
        if (meeting is null) return false;
        await access.RequireOccurrence(request.MeetingOccurrenceId, "manage");
        MeetingLifecycle.RequireAction(meeting, "reschedule"); await ValidateActor(actor); await RequireNoParticipation(meeting.MeetingOccurrenceId);
        var date = DateOnly.FromDateTime(request.ScheduledStartDateTime);
        await RequireAvailableDate(meeting.MeetingSeriesId, date, meeting.MeetingOccurrenceId, meeting.OccurrenceDate);
        var before = Snapshot(meeting); var now = MeetingLifecycle.UtcNow();
        var location = request.PhysicalLocationSpecified ? Clean(request.PhysicalLocation) : meeting.PhysicalLocation;
        var scheduledId = await StatusId("Scheduled");
        if (meeting.ScheduledStartDateTime == request.ScheduledStartDateTime && meeting.ScheduledEndDateTime == request.ScheduledEndDateTime &&
            location == meeting.PhysicalLocation && meeting.MeetingStatusId == scheduledId)
            throw new RequestValidationException("Change the date, time or location before rescheduling.");
        meeting.ScheduledStartDateTime = request.ScheduledStartDateTime; meeting.ScheduledEndDateTime = request.ScheduledEndDateTime;
        meeting.OccurrenceDate = date; meeting.PhysicalLocation = location; meeting.MeetingStatusId = scheduledId;
        meeting.ModifiedBy = actor; meeting.ModifiedOn = now;
        // Actual/cancellation data is never cleared. Eligibility requires an unstarted record.
        await _context.SaveChangesAsync(); await Audit(meeting, before, "Rescheduled", actor, now);
        await MeetingNotificationWriter.NotifyChange(_context,meeting.MeetingOccurrenceId,"Changed",actor);
        await transaction.CommitAsync(); return true;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static string Snapshot(MeetingOccurrence meeting) => JsonSerializer.Serialize(new {
        meeting.MeetingStatusId, meeting.OccurrenceDate, meeting.ScheduledStartDateTime, meeting.ScheduledEndDateTime,
        meeting.ActualStartDateTime, meeting.ActualEndDateTime, meeting.PhysicalLocation, meeting.MeetingLink,
        meeting.CancelledBy, meeting.CancelledOn, meeting.CancellationReason, meeting.ModifiedBy, meeting.ModifiedOn
    });

    private Task Audit(MeetingOccurrence meeting, string before, string action, int actor, DateTime now, string? remarks = null)
    {
        var after = Snapshot(meeting); var clock = now.ToString("O", CultureInfo.InvariantCulture);
        return _context.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId", "EntityName", "EntityId", "ActionType", "OldValue", "NewValue", "ChangedBy", "ChangedOn", "Remarks")
            VALUES ({meeting.MeetingOccurrenceId}, 'MeetingOccurrence', {meeting.MeetingOccurrenceId}, {action},
                CAST({before} AS jsonb), CAST({after} AS jsonb), {actor}, CAST({clock} AS timestamp without time zone), {remarks})
            """);
    }

    public async Task<List<MeetingLifecycleEvent>?> GetHistoryAsync(long id)
    {
        if (!await _context.MeetingOccurrences.AnyAsync(x => x.MeetingOccurrenceId == id)) return null;
        var rows = await _context.Database.SqlQuery<HistoryRow>($"""
            SELECT a."MeetingAuditLogId", a."ActionType", a."ChangedBy", e."EmployeeName" AS "ChangedByName",
                a."ChangedOn", a."Remarks", a."OldValue"::text AS "OldValue", a."NewValue"::text AS "NewValue"
            FROM "MeetingAuditLog" a JOIN "Employees" e ON e."EmployeeId" = a."ChangedBy"
            WHERE a."MeetingOccurrenceId" = {id} AND a."EntityName" = 'MeetingOccurrence'
            ORDER BY a."MeetingAuditLogId" DESC
            """).ToListAsync();
        return rows.Select(x => new MeetingLifecycleEvent {
            MeetingAuditLogId = x.MeetingAuditLogId, ActionType = x.ActionType, ChangedBy = x.ChangedBy,
            ChangedByName = x.ChangedByName, ChangedOn = x.ChangedOn, Remarks = x.Remarks,
            OldValue = x.OldValue is null ? null : JsonSerializer.Deserialize<JsonElement>(x.OldValue),
            NewValue = x.NewValue is null ? null : JsonSerializer.Deserialize<JsonElement>(x.NewValue)
        }).ToList();
    }
    public sealed class HistoryRow
    {
        public long MeetingAuditLogId { get; set; }
        public string ActionType { get; set; } = "";
        public int ChangedBy { get; set; }
        public string ChangedByName { get; set; } = "";
        public DateTime? ChangedOn { get; set; }
        public string? Remarks { get; set; }
        public string? OldValue { get; set; }
        public string? NewValue { get; set; }
    }
}
