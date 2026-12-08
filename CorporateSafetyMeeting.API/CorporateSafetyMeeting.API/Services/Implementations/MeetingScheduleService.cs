using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using CorporateSafetyMeeting.API.Common;

namespace CorporateSafetyMeeting.API.Services.Implementations
{
    public class MeetingScheduleService : IMeetingScheduleService
    {
        private readonly ApplicationDbContext _context;
        private readonly CorporateSafetyMeeting.API.Auth.MeetingAccess _access;
        private readonly IMeetingOccurrenceService _occurrences;

        public MeetingScheduleService(ApplicationDbContext context, CorporateSafetyMeeting.API.Auth.MeetingAccess access, IMeetingOccurrenceService occurrences)
        {
            _context = context;
            _access = access;
            _occurrences = occurrences;
        }

        public async Task<List<MeetingScheduleResponse>> GetAllAsync(bool includeInactive = false)
        {
            return await _context.MeetingSchedules
                .Where(x => _access.ManagedSeries().Contains(x.MeetingSeriesId))
                .Where(x => includeInactive || x.IsActive == 'Y')
                .Include(x => x.MeetingSeries)
                .OrderByDescending(x => x.StartDate)
                .Select(x => new MeetingScheduleResponse
                {
                    MeetingScheduleId = x.MeetingScheduleId,
                    MeetingSeriesId = x.MeetingSeriesId,
                    MeetingTitle = x.MeetingSeries != null ? x.MeetingSeries.Title : string.Empty,
                    StartDate = x.StartDate,
                    StartTime = x.StartTime,
                    EndTime = x.EndTime,
                    TimeZone = x.TimeZone,
                    PhysicalLocation = x.PhysicalLocation,
                    OnlineMeetingEnabled = x.OnlineMeetingEnabled,
                    IsActive = x.IsActive,
                    CreatedOn = x.CreatedOn
                })
                .ToListAsync();
        }

        public async Task<MeetingScheduleResponse?> GetByIdAsync(long id)
        {

            return await _context.MeetingSchedules
                .Where(x => x.MeetingScheduleId == id && x.IsActive == 'Y')
                .Include(x => x.MeetingSeries)
                .Select(x => new MeetingScheduleResponse
                {
                    MeetingScheduleId = x.MeetingScheduleId,
                    MeetingSeriesId = x.MeetingSeriesId,
                    MeetingTitle = x.MeetingSeries != null ? x.MeetingSeries.Title : string.Empty,
                    StartDate = x.StartDate,
                    StartTime = x.StartTime,
                    EndTime = x.EndTime,
                    TimeZone = x.TimeZone,
                    PhysicalLocation = x.PhysicalLocation,
                    OnlineMeetingEnabled = x.OnlineMeetingEnabled,
                    IsActive = x.IsActive,
                    CreatedOn = x.CreatedOn
                })
                .FirstOrDefaultAsync();
        }

        public async Task<MeetingScheduleResponse> CreateAsync(CreateMeetingScheduleRequest request)
        {
            await ValidateSeriesAsync(request);
            var entity = new MeetingSchedule
            {
                MeetingSeriesId = request.MeetingSeriesId,
                StartDate = request.StartDate,
                StartTime = request.StartTime,
                EndTime = request.EndTime,
                TimeZone = request.EffectiveTimeZone,
                PhysicalLocation = string.IsNullOrWhiteSpace(request.PhysicalLocation) ? null : request.PhysicalLocation.Trim(),
                OnlineMeetingEnabled = request.OnlineMeetingEnabled,
                IsActive = 'Y'
            };

            _context.MeetingSchedules.Add(entity);
            await _context.SaveChangesAsync();

            return await GetByIdAsync(entity.MeetingScheduleId)
                   ?? throw new Exception("Meeting Schedule could not be retrieved after creation.");
        }

        public async Task<int?> UpdateAsync(long id, CreateMeetingScheduleRequest request)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            var seriesId = await _context.MeetingSchedules.AsNoTracking().Where(x => x.MeetingScheduleId == id && x.IsActive == 'Y')
                .Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync();
            if (seriesId is null) return null;
            // Same lock order as generation and rescheduling: series first, then its occurrences.
            await MeetingSeriesLock.AcquireAsync(_context, seriesId.Value);
            var entity = await _context.MeetingSchedules
                .FirstOrDefaultAsync(x => x.MeetingScheduleId == id && x.IsActive == 'Y');

            if (entity == null)
                return null;

            await ValidateSeriesAsync(request);
            var before = new MeetingSchedule { MeetingSeriesId = entity.MeetingSeriesId, StartTime = entity.StartTime, EndTime = entity.EndTime,
                TimeZone = entity.TimeZone, PhysicalLocation = entity.PhysicalLocation };

            entity.MeetingSeriesId = request.MeetingSeriesId;
            entity.StartDate = request.StartDate;
            entity.StartTime = request.StartTime;
            entity.EndTime = request.EndTime;
            entity.TimeZone = request.EffectiveTimeZone;
            entity.PhysicalLocation = string.IsNullOrWhiteSpace(request.PhysicalLocation) ? null : request.PhysicalLocation.Trim();
            entity.OnlineMeetingEnabled = request.OnlineMeetingEnabled;

            await _context.SaveChangesAsync();
            // Upcoming meetings that still follow the old time/location/zone move with the schedule.
            var moved = before.MeetingSeriesId == entity.MeetingSeriesId
                ? await _occurrences.ApplyScheduleChangeAsync(before, entity, _access.EmployeeId) : 0;
            await transaction.CommitAsync();
            return moved;
        }

        private async Task ValidateSeriesAsync(CreateMeetingScheduleRequest request)
        {
            var series = await _context.MeetingSeries.AsNoTracking()
                .FirstOrDefaultAsync(x => x.MeetingSeriesId == request.MeetingSeriesId && x.IsActive == 'Y');
            if (series is null)
                throw new RequestValidationException("Select an active meeting series.");

            var mode = await _context.MeetingModesMasters.AsNoTracking()
                .FirstOrDefaultAsync(x => x.MeetingModeId == series.MeetingModeId && x.IsDeleted == 'N');
            if (mode is null)
                throw new RequestValidationException("The meeting series must have an active meeting mode.");

            // The existing master exposes names, not stable mode codes. Never hardcode numeric IDs.
            var name = mode.MeetingModeName.Trim();
            var physical = name.Equals("Physical", StringComparison.OrdinalIgnoreCase);
            var online = name.Equals("Online", StringComparison.OrdinalIgnoreCase);
            var hybrid = name.Equals("Hybrid", StringComparison.OrdinalIgnoreCase);
            if (physical && request.OnlineMeetingEnabled == 'Y')
                throw new RequestValidationException("Physical meetings cannot enable online attendance.");
            if ((online || hybrid) && request.OnlineMeetingEnabled != 'Y')
                throw new RequestValidationException("Enable online attendance for online or hybrid meetings.");
            if ((physical || hybrid) && string.IsNullOrWhiteSpace(request.PhysicalLocation))
                throw new RequestValidationException("Enter a physical location for physical or hybrid meetings.");
        }

        // Reactivates a schedule. Its series must be active, and it must still suit the series' meeting mode.
        public async Task<bool?> RestoreAsync(long id)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            var seriesId = await _context.MeetingSchedules.AsNoTracking().Where(x => x.MeetingScheduleId == id)
                .Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync();
            if (seriesId is null) return null;
            await MeetingSeriesLock.AcquireAsync(_context, seriesId.Value);
            var entity = await _context.MeetingSchedules.FirstOrDefaultAsync(x => x.MeetingScheduleId == id);
            if (entity == null) return null;
            if (entity.IsActive == 'Y') return false;
            if (!await _context.MeetingSeries.AnyAsync(x => x.MeetingSeriesId == entity.MeetingSeriesId && x.IsActive == 'Y'))
                throw new RequestConflictException("Restore its meeting series first, then restore this schedule.");
            await ValidateSeriesAsync(new CreateMeetingScheduleRequest
            {
                MeetingSeriesId = entity.MeetingSeriesId, StartDate = entity.StartDate, StartTime = entity.StartTime, EndTime = entity.EndTime,
                TimeZone = entity.TimeZone, PhysicalLocation = entity.PhysicalLocation, OnlineMeetingEnabled = entity.OnlineMeetingEnabled
            });
            entity.IsActive = 'Y';
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return true;
        }

        public async Task<bool> DeleteAsync(long id)
        {
            var entity = await _context.MeetingSchedules
                .FirstOrDefaultAsync(x => x.MeetingScheduleId == id && x.IsActive == 'Y');

            if (entity == null)
                return false;

            entity.IsActive = 'N';

            await _context.SaveChangesAsync();

            return true;
        }
    }
}
