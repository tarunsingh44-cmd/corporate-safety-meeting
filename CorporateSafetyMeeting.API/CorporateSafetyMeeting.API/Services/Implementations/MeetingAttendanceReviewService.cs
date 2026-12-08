using System.Data;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Responses;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class MeetingAttendanceReviewService(ApplicationDbContext db, MeetingAccess access, AttendanceCorrectionService corrections)
{
    public async Task<AttendanceReviewResponse> GetAsync(long occurrenceId)
    {
        // Read one consistent snapshot while joins, departures and meeting end can commit concurrently.
        // Reviewing records must never update attendance or acquire the live-room runtime gate.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
        await access.RequireOccurrence(occurrenceId);
        var meeting = await db.MeetingOccurrences.AsNoTracking().Include(x => x.MeetingSeries).Include(x => x.MeetingStatus).Where(x => x.MeetingOccurrenceId == occurrenceId)
            .SingleOrDefaultAsync() ?? throw new MeetingAccessException(404);
        var all = await access.CanReviewAttendance(occurrenceId);
        var employeeId = access.EmployeeId;
        var manager = await access.ManagedOccurrences().ContainsAsync(occurrenceId);
        var statuses = await corrections.Statuses();
        var canCorrect = manager && AttendanceCorrectionService.Completed(meeting) && !await corrections.OpenVisits(occurrenceId) && statuses.Count > 0;
        var outcomes = await corrections.Read(occurrenceId).Where(x => all || x.EmployeeId == employeeId).ToDictionaryAsync(x => x.EmployeeId);
        var now = MeetingLifecycle.UtcNow();
        var assignments = await db.Database.SqlQuery<AttendanceReviewAssignment>($"""
            SELECT p."EmployeeId", p."IsDeleted" = 'N' AS "Assigned", p."IsRequired" = 'Y' AS "Required",
                   r."RoleName", p."MeetingParticipantId"
            FROM "MeetingParticipant" p
            LEFT JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = p."ParticipantRoleId"
            WHERE p."MeetingOccurrenceId" = {occurrenceId} AND ({all} OR p."EmployeeId" = {employeeId})
            """).ToListAsync();
        var records = await db.MeetingAttendances.AsNoTracking()
            .Where(x => x.MeetingOccurrenceId == occurrenceId && (all || x.EmployeeId == employeeId))
            .OrderBy(x => x.MeetingAttendanceId)
            .Select(x => new AttendanceReviewRecord(x.MeetingAttendanceId, x.EmployeeId, x.AttendanceStatusId,
                x.AttendanceStatus!.StatusName, "Manual", x.JoinTime, x.LeaveTime, x.DurationMinutes, new List<AttendanceReviewVisit>()))
            .ToListAsync();
        var intervals = await (from visit in db.AttendanceIntervals.AsNoTracking()
                               join attendance in db.MeetingAttendances on visit.MeetingAttendanceId equals attendance.MeetingAttendanceId
                               where attendance.MeetingOccurrenceId == occurrenceId && (all || attendance.EmployeeId == employeeId)
                               orderby visit.JoinedOn, visit.Id
                               select new { visit.MeetingAttendanceId, visit.JoinedOn, visit.LeftOn, visit.LastSeenOn, visit.CloseReason })
            .ToListAsync();
        var visits = intervals.Select(x => new AttendanceReviewVisit(x.MeetingAttendanceId, x.JoinedOn, x.LeftOn,
            x.LastSeenOn, x.CloseReason, (int)Math.Clamp(((x.LeftOn ?? x.LastSeenOn) - x.JoinedOn).TotalSeconds, 0, int.MaxValue)))
            .ToLookup(x => x.MeetingAttendanceId);
        var intervalGroups = intervals.ToLookup(x => x.MeetingAttendanceId);
        records = records.Select(record => {
            var history = visits[record.MeetingAttendanceId].ToList();
            return history.Count == 0 ? record : record with { Source = "Room", Visits = history,
                // Round only after combining visits, preserving subsecond timing across short visits.
                DurationMinutes = (int)Math.Min(int.MaxValue, Math.Floor(intervalGroups[record.MeetingAttendanceId]
                    .Sum(visit => Math.Max(0, ((visit.LeftOn ?? visit.LastSeenOn) - visit.JoinedOn).TotalSeconds)) / 60)) };
        }).ToList();
        var byEmployee = records.ToLookup(x => x.EmployeeId);
        var roster = assignments.OrderByDescending(x => x.Assigned).ThenByDescending(x => x.MeetingParticipantId)
            .GroupBy(x => x.EmployeeId).ToDictionary(x => x.Key, x => x.First());
        // Removed assignments without attendance are omitted; recorded history remains visible to reviewers.
        var employeeIds = assignments.Where(x => x.Assigned).Select(x => x.EmployeeId)
            .Union(records.Select(x => x.EmployeeId)).Union(outcomes.Keys).ToArray();
        var sources = await corrections.Sources(occurrenceId, employeeIds);
        var employees = await db.Database.SqlQuery<AttendanceReviewEmployee>($"""
            SELECT "EmployeeId", "EmployeeName", "EmployeeCode", "IsDeleted" = 'N' AS "Active" FROM "Employees"
            """).Where(x => employeeIds.Contains(x.EmployeeId)).ToDictionaryAsync(x => x.EmployeeId);
        var people = employeeIds.Select(id => {
            roster.TryGetValue(id, out var assignment); employees.TryGetValue(id, out var employee);
            var entries = byEmployee[id].ToList();
            return new AttendanceReviewPerson(id, employee?.EmployeeName ?? "Unknown employee", employee?.EmployeeCode ?? "",
                employee?.Active ?? false, assignment?.RoleName, assignment is null ? "Unassigned" : assignment.Assigned ? "Assigned" : "Removed",
                assignment?.Required ?? false, id == employeeId, entries.Count > 1, entries,
                outcomes.TryGetValue(id, out var outcome) ? AttendanceCorrectionService.Response(outcome, sources[id]) : null,
                canCorrect ? sources[id].Token : null);
        }).OrderBy(x => x.EmployeeName).ThenBy(x => x.EmployeeId).ToList();
        var summary = new AttendanceReviewSummary(people.Count(x => x.Assignment == "Assigned"), people.Count(x => x.Records.Count > 0),
            people.Count(x => x.Assignment == "Assigned" && x.Records.Count == 0), intervals.Count(x => x.LeftOn is null),
            people.Count(x => x.NeedsReview));
        await transaction.CommitAsync();
        var message = !manager ? "The organizer or an administrator can record reviewed outcomes after the meeting ends. Original attendance remains visible." :
            canCorrect ? "Review the original evidence, then save an outcome with a reason. Original records and room visits are retained." :
            "Reviewed outcomes can be changed only in a valid Completed meeting with no open room visits and available attendance statuses. Closed meetings are read-only.";
        return new AttendanceReviewResponse(occurrenceId, meeting.MeetingCode, meeting.MeetingSeries!.Title, meeting.MeetingStatus!.StatusName, all,
            DateTime.SpecifyKind(now, DateTimeKind.Utc), summary, people, canCorrect, message, AttendanceCorrectionService.MaxMinutes(meeting),
            people.Count(x => x.Correction is { State: "Approved", SourceChanged: false }), canCorrect ? statuses : []) {FacilityId=meeting.FacilityId,FacilityPath=meeting.FacilityPath};
    }
}

public sealed class AttendanceReviewAssignment
{
    public int EmployeeId { get; set; }
    public long MeetingParticipantId { get; set; }
    public bool Assigned { get; set; }
    public bool Required { get; set; }
    public string? RoleName { get; set; }
}
public sealed class AttendanceReviewEmployee
{
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = "";
    public string EmployeeCode { get; set; } = "";
    public bool Active { get; set; }
}
