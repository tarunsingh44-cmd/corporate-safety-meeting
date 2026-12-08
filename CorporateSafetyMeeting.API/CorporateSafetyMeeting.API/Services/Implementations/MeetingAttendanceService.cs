using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations
{
    public class MeetingAttendanceService : IMeetingAttendanceService
    {
        private readonly ApplicationDbContext _context;

        public MeetingAttendanceService(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<List<MeetingAttendanceResponse>> GetAllAsync()
        {
            return await _context.MeetingAttendances
                .Select(x => new MeetingAttendanceResponse
                {
                    MeetingAttendanceId = x.MeetingAttendanceId,
                    MeetingOccurrenceId = x.MeetingOccurrenceId,
                    EmployeeId = x.EmployeeId,
                    AttendanceStatusId = x.AttendanceStatusId,
                    JoinTime = x.JoinTime,
                    LeaveTime = x.LeaveTime,
                    DurationMinutes = x.DurationMinutes,
                    Remarks = x.Remarks,
                    ApprovedBy = x.ApprovedBy,
                    ApprovedOn = x.ApprovedOn,
                    CreatedOn = x.CreatedOn
                })
                .ToListAsync();
        }

        public async Task<MeetingAttendanceResponse?> GetByIdAsync(long id)
        {
            return await _context.MeetingAttendances
                .Where(x => x.MeetingAttendanceId == id)
                .Select(x => new MeetingAttendanceResponse
                {
                    MeetingAttendanceId = x.MeetingAttendanceId,
                    MeetingOccurrenceId = x.MeetingOccurrenceId,
                    EmployeeId = x.EmployeeId,
                    AttendanceStatusId = x.AttendanceStatusId,
                    JoinTime = x.JoinTime,
                    LeaveTime = x.LeaveTime,
                    DurationMinutes = x.DurationMinutes,
                    Remarks = x.Remarks,
                    ApprovedBy = x.ApprovedBy,
                    ApprovedOn = x.ApprovedOn,
                    CreatedOn = x.CreatedOn
                })
                .FirstOrDefaultAsync();
        }


        private async Task<MeetingOccurrence> ActiveMeeting(long id)
        {
            var meeting = await MeetingLifecycle.LockAsync(_context, id);
            if (meeting is null) throw new RequestValidationException("Meeting occurrence not found.");
            MeetingLifecycle.RequireActive(meeting);
            return meeting;
        }

        private async Task ValidateSelections(int employeeId, int statusId)
        {
            if (!await _context.Database.SqlQuery<int>($"""
                SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId" = {employeeId} AND "IsDeleted" = 'N'
                """).AnyAsync()) throw new RequestValidationException("Select an active employee.");
            if (!await _context.AttendanceStatuses.AnyAsync(x => x.AttendanceStatusId == statusId && x.IsDeleted == 'N'))
                throw new RequestValidationException("Select an active attendance status.");
        }

        private static DateTime? Clock(DateTime? value)
        {
            if (value?.Kind == DateTimeKind.Local) throw new RequestValidationException("Use UTC (Z) for attendance timestamps.");
            return value.HasValue ? DateTime.SpecifyKind(value.Value, DateTimeKind.Unspecified) : null;
        }

        private static void ApplyRecord(MeetingAttendance entity, CreateMeetingAttendanceRequest request, MeetingOccurrence meeting)
        {
            var join = Clock(request.JoinTime); var leave = Clock(request.LeaveTime); var now = MeetingLifecycle.UtcNow();
            if ((leave.HasValue && !join.HasValue) || leave < join || join < meeting.ActualStartDateTime || join > now || leave > now)
                throw new RequestValidationException("Attendance times must be between the actual meeting start and now; leave cannot precede join.");
            if (request.Remarks?.Length > 500) throw new RequestValidationException("Remarks cannot exceed 500 characters.");
            entity.AttendanceStatusId = request.AttendanceStatusId; entity.JoinTime = join; entity.LeaveTime = leave;
            entity.DurationMinutes = join.HasValue && leave.HasValue ? (int)(leave.Value - join.Value).TotalMinutes : null;
            entity.Remarks = request.Remarks; entity.ApprovedBy = request.ApprovedBy;
            entity.ApprovedOn = request.ApprovedBy.HasValue ? now : null;
        }

        public async Task<MeetingAttendanceResponse> CreateAsync(CreateMeetingAttendanceRequest request)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            var meeting = await ActiveMeeting(request.MeetingOccurrenceId);
            await ValidateSelections(request.EmployeeId, request.AttendanceStatusId);
            if (await _context.MeetingAttendances.AnyAsync(x => x.MeetingOccurrenceId == request.MeetingOccurrenceId && x.EmployeeId == request.EmployeeId))
                throw new RequestConflictException("Attendance already exists for this employee and meeting.");
            var entity = new MeetingAttendance { MeetingOccurrenceId = request.MeetingOccurrenceId, EmployeeId = request.EmployeeId, CreatedOn = MeetingLifecycle.UtcNow() };
            ApplyRecord(entity, request, meeting); _context.MeetingAttendances.Add(entity);
            await _context.SaveChangesAsync(); await transaction.CommitAsync();
            return (await GetByIdAsync(entity.MeetingAttendanceId))!;
        }

        public async Task<bool> UpdateAsync(long id, CreateMeetingAttendanceRequest request)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            var occurrenceId = await _context.MeetingAttendances.AsNoTracking().Where(x => x.MeetingAttendanceId == id)
                .Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync();
            if (!occurrenceId.HasValue) return false;
            var meeting = await ActiveMeeting(occurrenceId.Value);
            var entity = await _context.MeetingAttendances.SingleOrDefaultAsync(x => x.MeetingAttendanceId == id);
            if (entity is null) return false;
            if (entity.MeetingOccurrenceId != request.MeetingOccurrenceId || entity.EmployeeId != request.EmployeeId)
                throw new RequestConflictException("Attendance cannot be reassigned to another meeting or employee.");
            await RoomAttendance.RequireManual(_context, id);
            await ValidateSelections(request.EmployeeId, request.AttendanceStatusId);
            ApplyRecord(entity, request, meeting);
            await _context.SaveChangesAsync(); await transaction.CommitAsync(); return true;
        }

        public async Task<bool> DeleteAsync(long id)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            var occurrenceId = await _context.MeetingAttendances.AsNoTracking().Where(x => x.MeetingAttendanceId == id)
                .Select(x => (long?)x.MeetingOccurrenceId).SingleOrDefaultAsync();
            if (!occurrenceId.HasValue) return false;
            await ActiveMeeting(occurrenceId.Value);
            var entity = await _context.MeetingAttendances.SingleOrDefaultAsync(x => x.MeetingAttendanceId == id);
            if (entity is null) return false;
            if (entity.JoinTime.HasValue || entity.LeaveTime.HasValue)
                throw new RequestConflictException("Recorded participation cannot be deleted. Correct the attendance record while the meeting is active.");
            _context.MeetingAttendances.Remove(entity);
            await _context.SaveChangesAsync(); await transaction.CommitAsync(); return true;
        }

        public async Task<MeetingAttendanceResponse> MarkAttendanceAsync(MarkAttendanceRequest request)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            await ActiveMeeting(request.MeetingOccurrenceId); await ValidateSelections(request.EmployeeId, request.AttendanceStatusId);
            var rows = await _context.MeetingAttendances.Where(x => x.MeetingOccurrenceId == request.MeetingOccurrenceId && x.EmployeeId == request.EmployeeId).ToListAsync();
            if (rows.Count > 1) throw new RequestConflictException("Multiple attendance records exist. Resolve them before recording participation.");
            var attendance = rows.SingleOrDefault();
            if (attendance is not null) await RoomAttendance.RequireManual(_context, attendance.MeetingAttendanceId);
            if (attendance?.LeaveTime is not null) throw new RequestConflictException("Attendance is already closed. Use the attendance correction workflow while the meeting is active.");
            if (request.Remarks?.Length > 500) throw new RequestValidationException("Remarks cannot exceed 500 characters.");
            if (attendance is null)
            {
                attendance = new MeetingAttendance { MeetingOccurrenceId = request.MeetingOccurrenceId, EmployeeId = request.EmployeeId, CreatedOn = MeetingLifecycle.UtcNow() };
                _context.MeetingAttendances.Add(attendance);
            }
            attendance.AttendanceStatusId = request.AttendanceStatusId; attendance.JoinTime ??= MeetingLifecycle.UtcNow();
            attendance.Remarks = request.Remarks;
            await _context.SaveChangesAsync(); await transaction.CommitAsync();
            return (await GetByIdAsync(attendance.MeetingAttendanceId))!;
        }

        public async Task<bool> LeaveMeetingAsync(long meetingOccurrenceId, int employeeId)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            await ActiveMeeting(meetingOccurrenceId);
            var rows = await _context.MeetingAttendances.Where(x => x.MeetingOccurrenceId == meetingOccurrenceId && x.EmployeeId == employeeId).ToListAsync();
            if (rows.Count > 1) throw new RequestConflictException("Multiple attendance records exist. Resolve them before recording participation.");
            var attendance = rows.SingleOrDefault();
            if (attendance is null) return false;
            await RoomAttendance.RequireManual(_context, attendance.MeetingAttendanceId);
            var now = MeetingLifecycle.UtcNow();
            if (!attendance.JoinTime.HasValue || attendance.LeaveTime.HasValue || attendance.JoinTime > now)
                throw new RequestConflictException("Only an open attendance record with a valid join time can be closed.");
            attendance.LeaveTime = now; attendance.DurationMinutes = (int)(now - attendance.JoinTime.Value).TotalMinutes;
            await _context.SaveChangesAsync(); await transaction.CommitAsync(); return true;
        }

        public async Task<List<MeetingAttendanceResponse>> GetByOccurrenceAsync(long meetingOccurrenceId)
        {
            return await _context.MeetingAttendances
                .Where(x => x.MeetingOccurrenceId == meetingOccurrenceId)
                .Select(x => new MeetingAttendanceResponse
                {
                    MeetingAttendanceId = x.MeetingAttendanceId,
                    MeetingOccurrenceId = x.MeetingOccurrenceId,
                    EmployeeId = x.EmployeeId,
                    AttendanceStatusId = x.AttendanceStatusId,
                    JoinTime = x.JoinTime,
                    LeaveTime = x.LeaveTime,
                    DurationMinutes = x.DurationMinutes,
                    Remarks = x.Remarks,
                    ApprovedBy = x.ApprovedBy,
                    ApprovedOn = x.ApprovedOn,
                    CreatedOn = x.CreatedOn
                })
                .ToListAsync();
        }
        public async Task<AttendanceSummaryResponse> GetAttendanceSummaryAsync(long meetingOccurrenceId)
        {
            var attendance = await _context.MeetingAttendances
                .Where(x => x.MeetingOccurrenceId == meetingOccurrenceId)
                .Select(x => x.AttendanceStatus!.StatusName)
                .ToListAsync();

            int total = attendance.Count;

            if (total == 0)
            {
                return new AttendanceSummaryResponse();
            }

            int present = attendance.Count(x => string.Equals(x, "Present", StringComparison.OrdinalIgnoreCase));
            int absent = attendance.Count(x => string.Equals(x, "Absent", StringComparison.OrdinalIgnoreCase));
            int late = attendance.Count(x => string.Equals(x, "Late", StringComparison.OrdinalIgnoreCase));
            int excused = attendance.Count(x => string.Equals(x, "Excused", StringComparison.OrdinalIgnoreCase));

            return new AttendanceSummaryResponse
            {
                TotalParticipants = total,
                Present = present,
                Absent = absent,
                Late = late,
                Excused = excused,
                AttendancePercentage = (double)present * 100 / total
            };
        }

    }
}
