using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

internal static class RoomAttendance
{
    // Caller holds the occurrence lock. Existing manually recorded attendance is never reinterpreted.
    internal static async Task<MeetingAttendance> Join(ApplicationDbContext db, long occurrenceId, int employee, DateTime now)
    {
        var rows = await db.MeetingAttendances.Where(x => x.MeetingOccurrenceId == occurrenceId && x.EmployeeId == employee).ToListAsync();
        if (rows.Count > 1) throw new RequestConflictException("Duplicate attendance records need administrator review before joining.");
        var attendance = rows.SingleOrDefault();
        var intervals = attendance is null ? [] : await db.AttendanceIntervals.Where(x => x.MeetingAttendanceId == attendance.MeetingAttendanceId).ToListAsync();
        // A roll-call record (hybrid meeting: marked in the room, then joined online) is taken over by the room.
        var rollCall = attendance is not null && attendance.Remarks == RollCallService.Remark && !attendance.LeaveTime.HasValue && !attendance.ApprovedBy.HasValue && !attendance.ApprovedOn.HasValue;
        if (attendance is not null && intervals.Count == 0 && !rollCall && (attendance.JoinTime.HasValue || attendance.LeaveTime.HasValue || attendance.ApprovedBy.HasValue || attendance.ApprovedOn.HasValue))
            throw new RequestConflictException("Attendance was previously recorded manually. Ask the administrator to review it before joining this room.");
        var statuses = await db.AttendanceStatuses.Where(x => x.StatusName == "Present" && x.IsDeleted == 'N').Select(x => x.AttendanceStatusId).ToListAsync();
        if (statuses.Count != 1) throw new RequestConflictException("Configure one active Present attendance status before joining.");
        if (attendance is null)
        {
            attendance = new MeetingAttendance { MeetingOccurrenceId = occurrenceId, EmployeeId = employee, AttendanceStatusId = statuses[0], CreatedOn = now };
            db.MeetingAttendances.Add(attendance); await db.SaveChangesAsync();
        }
        if (intervals.All(x => x.LeftOn.HasValue))
        {
            var interval = new MeetingAttendanceInterval { MeetingAttendanceId = attendance.MeetingAttendanceId, JoinedOn = now, LastSeenOn = now };
            intervals.Add(interval); db.AttendanceIntervals.Add(interval);
        }
        foreach (var interval in intervals.Where(x => !x.LeftOn.HasValue)) interval.LastSeenOn = now;
        attendance.AttendanceStatusId = statuses[0]; attendance.JoinTime ??= now; attendance.LeaveTime = null;
        attendance.DurationMinutes = TotalMinutes(intervals, now);
        return attendance;
    }

    internal static int TotalMinutes(IEnumerable<MeetingAttendanceInterval> intervals, DateTime now) =>
        (int)Math.Floor(intervals.Sum(x => Math.Max(0, ((x.LeftOn ?? now) - x.JoinedOn).TotalSeconds)) / 60);

    internal static async Task Close(ApplicationDbContext db, MeetingAttendance attendance, DateTime at, string reason)
    {
        var intervals = await db.AttendanceIntervals.Where(x => x.MeetingAttendanceId == attendance.MeetingAttendanceId).ToListAsync();
        foreach (var interval in intervals.Where(x => !x.LeftOn.HasValue))
        {
            interval.LeftOn = at < interval.JoinedOn ? interval.JoinedOn : at;
            interval.CloseReason = reason;
        }
        attendance.LeaveTime = intervals.Count == 0 ? at : intervals.Max(x => x.LeftOn);
        attendance.DurationMinutes = intervals.Count == 0 ? (int)(at - attendance.JoinTime!.Value).TotalMinutes : TotalMinutes(intervals, at);
    }

    internal static async Task RequireManual(ApplicationDbContext db, long attendanceId)
    {
        if (await db.AttendanceIntervals.AnyAsync(x => x.MeetingAttendanceId == attendanceId))
            throw new RequestConflictException("Room attendance is recorded from join/leave intervals and cannot be overwritten by manual attendance actions.");
    }
}
