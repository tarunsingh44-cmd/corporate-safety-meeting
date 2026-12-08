using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using CorporateSafetyMeeting.API.Common;

namespace CorporateSafetyMeeting.API.Services.Implementations
{
    public class MeetingRecurrenceService : IMeetingRecurrenceService
    {
        private readonly ApplicationDbContext _context;
        private readonly CorporateSafetyMeeting.API.Auth.MeetingAccess _access;

        public MeetingRecurrenceService(ApplicationDbContext context, CorporateSafetyMeeting.API.Auth.MeetingAccess access)
        {
            _context = context;
            _access = access;
        }

        public async Task<List<MeetingRecurrenceResponse>> GetAllAsync()
        {
            return await _context.MeetingRecurrences
                .Where(x => _access.ManagedSeries().Contains(x.MeetingSeriesId))
                .Include(x => x.MeetingSeries)
                .Include(x => x.RecurrenceFrequency)
                .OrderByDescending(x => x.CreatedOn)
                .Select(x => new MeetingRecurrenceResponse
                {
                    MeetingRecurrenceId = x.MeetingRecurrenceId,
                    MeetingSeriesId = x.MeetingSeriesId,
                    RecurrenceFrequencyId = x.RecurrenceFrequencyId,
                    FrequencyName = x.RecurrenceFrequency != null ? x.RecurrenceFrequency.FrequencyName : "",
                    RepeatInterval = x.RepeatInterval,
                    DaysOfWeek = x.DaysOfWeek,
                    DayOfMonth = x.DayOfMonth,
                    MonthOfYear = x.MonthOfYear,
                    RecurrenceEndType = x.RecurrenceEndType,
                    EndDate = x.EndDate,
                    TotalOccurrences = x.TotalOccurrences,
                    CreatedOn = x.CreatedOn
                })
                .ToListAsync();
        }

        public async Task<MeetingRecurrenceResponse?> GetByIdAsync(long id)
        {
            return await _context.MeetingRecurrences
                .Where(x => x.MeetingRecurrenceId == id)
                .Include(x => x.MeetingSeries)
                .Include(x => x.RecurrenceFrequency)
                .Select(x => new MeetingRecurrenceResponse
                {
                    MeetingRecurrenceId = x.MeetingRecurrenceId,
                    MeetingSeriesId = x.MeetingSeriesId,
                    RecurrenceFrequencyId = x.RecurrenceFrequencyId,
                    FrequencyName = x.RecurrenceFrequency != null ? x.RecurrenceFrequency.FrequencyName : "",
                    RepeatInterval = x.RepeatInterval,
                    DaysOfWeek = x.DaysOfWeek,
                    DayOfMonth = x.DayOfMonth,
                    MonthOfYear = x.MonthOfYear,
                    RecurrenceEndType = x.RecurrenceEndType,
                    EndDate = x.EndDate,
                    TotalOccurrences = x.TotalOccurrences,
                    CreatedOn = x.CreatedOn
                })
                .FirstOrDefaultAsync();
        }

        public async Task<MeetingRecurrenceResponse> CreateAsync(CreateMeetingRecurrenceRequest request)
        {
            await using var transaction = await AmbientTransaction.BeginAsync(_context);
            var series = (await MeetingSeriesLock.AcquireAsync(_context, request.MeetingSeriesId))
                .SingleOrDefault(x => x.MeetingSeriesId == request.MeetingSeriesId);
            var frequency = await ValidateAsync(series, request);
            if (await _context.MeetingRecurrences.AnyAsync(x => x.MeetingSeriesId == request.MeetingSeriesId))
                throw new RequestConflictException("This series already has a recurrence. Edit its existing configuration.");

            var entity = new MeetingRecurrence();
            Apply(entity, request, frequency);
            _context.MeetingRecurrences.Add(entity);
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return await GetByIdAsync(entity.MeetingRecurrenceId)
                ?? throw new InvalidOperationException("Unable to retrieve the created recurrence.");
        }

        public async Task<bool> UpdateAsync(long id, CreateMeetingRecurrenceRequest request)
        {
            var original = await _context.MeetingRecurrences.AsNoTracking().FirstOrDefaultAsync(x => x.MeetingRecurrenceId == id);
            if (original is null) return false;

            await using var transaction = await _context.Database.BeginTransactionAsync();
            var lockedSeries = await MeetingSeriesLock.AcquireAsync(_context, original.MeetingSeriesId, request.MeetingSeriesId);
            var entity = await _context.MeetingRecurrences.FirstOrDefaultAsync(x => x.MeetingRecurrenceId == id);
            if (entity is null) return false;
            if (entity.MeetingSeriesId != original.MeetingSeriesId)
                throw new RequestConflictException("The recurrence changed. Refresh and retry.");

            var frequency = await ValidateAsync(lockedSeries.SingleOrDefault(x => x.MeetingSeriesId == request.MeetingSeriesId), request);
            if (await _context.MeetingRecurrences.AnyAsync(x => x.MeetingSeriesId == request.MeetingSeriesId && x.MeetingRecurrenceId != id))
                throw new RequestConflictException("The selected series already has a recurrence.");
            Apply(entity, request, frequency);
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return true;
        }

        public async Task<bool> DeleteAsync(long id)
        {
            var original = await _context.MeetingRecurrences.AsNoTracking().FirstOrDefaultAsync(x => x.MeetingRecurrenceId == id);
            if (original is null) return false;
            await using var transaction = await _context.Database.BeginTransactionAsync();
            await MeetingSeriesLock.AcquireAsync(_context, original.MeetingSeriesId);
            var entity = await _context.MeetingRecurrences.FirstOrDefaultAsync(x => x.MeetingRecurrenceId == id);
            if (entity is null) return false;
            if (entity.MeetingSeriesId != original.MeetingSeriesId)
                throw new RequestConflictException("The recurrence changed. Refresh and retry.");
            _context.MeetingRecurrences.Remove(entity);
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return true;
        }

        private async Task<string> ValidateAsync(MeetingSeries? series, CreateMeetingRecurrenceRequest request)
        {
            if (series is null || series.IsActive != 'Y' || series.IsRecurring != 'Y')
                throw new RequestValidationException("Select an active recurring meeting series.");
            if (!await _context.MeetingTypes.AnyAsync(x => x.MeetingTypeId == series.MeetingTypeId &&
                x.IsDeleted == 'N' && x.IsRecurringAllowed == 'Y'))
                throw new RequestValidationException("The meeting type does not allow recurrence.");
            var master = await _context.RecurrenceFrequencies.AsNoTracking()
                .FirstOrDefaultAsync(x => x.RecurrenceFrequencyId == request.RecurrenceFrequencyId && x.IsDeleted == 'N');
            if (master is null) throw new RequestValidationException("Select an active recurrence frequency.");
            var frequency = RecurrenceRules.Validate(request, master.FrequencyName);

            var starts = await _context.MeetingSchedules.Where(x => x.MeetingSeriesId == series.MeetingSeriesId && x.IsActive == 'Y')
                .Select(x => x.StartDate).ToListAsync();
            if (starts.Count == 1) RecurrenceRules.Dates(starts[0], request, frequency);
            return frequency;
        }

        private static void Apply(MeetingRecurrence entity, CreateMeetingRecurrenceRequest request, string frequency)
        {
            entity.MeetingSeriesId = request.MeetingSeriesId;
            entity.RecurrenceFrequencyId = request.RecurrenceFrequencyId;
            entity.RepeatInterval = request.RepeatInterval;
            entity.DaysOfWeek = frequency == "WEEKLY" ? RecurrenceRules.NormalizeWeekdays(request.DaysOfWeek!) : null;
            entity.DayOfMonth = request.DayOfMonth;
            entity.MonthOfYear = request.MonthOfYear;
            entity.RecurrenceEndType = request.RecurrenceEndType;
            entity.EndDate = request.EndDate;
            entity.TotalOccurrences = request.TotalOccurrences;
        }
    }
}
