using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// Attendance for many people at once, mainly for in-person meetings where nobody joins the online room.
//  * During the meeting the host or organizer takes a roll call: Present/Late start a manual attendance record
//    timed from now (closed when the meeting ends); Absent/Excused record the status without a time.
//    People who joined the online room are tracked automatically and are skipped.
//  * After the meeting the organizer can save reviewed outcomes for many people with one reason
//    (the same rules and evidence checks as reviewing one person).
public sealed class RollCallService(ApplicationDbContext db, MeetingAccess access, AttendanceCorrectionService corrections)
{
    public const string Remark = "Roll call";

    public async Task<RollCallResult> TakeAsync(long id, RollCallRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.Employees(db);
        var seriesId = await db.MeetingOccurrences.Where(x => x.MeetingOccurrenceId == id).Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync()
            ?? throw new MeetingAccessException(404);
        await MeetingSeriesLock.AcquireAsync(db, seriesId);
        var meeting = await MeetingLifecycle.LockAsync(db, id) ?? throw new MeetingAccessException(404);
        await access.RequireOccurrence(id);
        if (!await access.CanReviewAttendance(id)) throw new MeetingAccessException(403);
        if (!MeetingLifecycle.AllowedActions(meeting).Contains("end"))
            throw new RequestConflictException("Take a roll call while the meeting is in progress. After it ends, use Review attendance.");
        MeetingLifecycle.RequireActive(meeting);

        var statuses = (await corrections.Statuses()).ToDictionary(x => x.StatusName, x => x.AttendanceStatusId);
        var entries = request.Entries.GroupBy(x => x.EmployeeId).Select(x => x.Last()).ToList();
        var ids = entries.Select(x => x.EmployeeId).ToArray();
        var assigned = (await db.Database.SqlQuery<int>($"""
            SELECT DISTINCT p."EmployeeId" AS "Value" FROM "MeetingParticipant" p
            JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = p."ParticipantRoleId"
            JOIN "Employees" e ON e."EmployeeId" = p."EmployeeId"
            WHERE p."MeetingOccurrenceId" = {id} AND p."IsDeleted" = 'N' AND r."IsDeleted" = 'N' AND e."IsDeleted" = 'N' AND p."EmployeeId" = ANY({ids})
            """).ToListAsync()).ToHashSet();
        foreach (var entry in entries)
        {
            if (!assigned.Contains(entry.EmployeeId)) throw new RequestValidationException("Everyone in the roll call must be an active participant of this meeting. Refresh and try again.");
            if (!statuses.ContainsKey(entry.Status)) throw new RequestValidationException($"The {entry.Status} attendance status is not available. Ask an administrator to restore it.");
        }

        var rows = (await db.MeetingAttendances.Where(x => x.MeetingOccurrenceId == id && ids.Contains(x.EmployeeId)).ToListAsync()).ToLookup(x => x.EmployeeId);
        var attendanceIds = rows.SelectMany(x => x).Select(x => x.MeetingAttendanceId).ToArray();
        var online = (await db.AttendanceIntervals.Where(x => attendanceIds.Contains(x.MeetingAttendanceId)).Select(x => x.MeetingAttendanceId).Distinct().ToListAsync()).ToHashSet();
        var now = MeetingLifecycle.UtcNow();
        var result = new RollCallResult();
        foreach (var entry in entries)
        {
            var existing = rows[entry.EmployeeId].ToList();
            if (existing.Count > 1) { result.NeedsReview++; continue; }
            var row = existing.SingleOrDefault();
            if (row is not null && online.Contains(row.MeetingAttendanceId)) { result.JoinedOnline++; continue; }
            if (row?.LeaveTime is not null) { result.AlreadyClosed++; continue; }
            var present = entry.Status is "Present" or "Late";
            if (row is null)
            {
                row = new MeetingAttendance { MeetingOccurrenceId = id, EmployeeId = entry.EmployeeId, CreatedOn = now };
                db.MeetingAttendances.Add(row);
            }
            row.AttendanceStatusId = statuses[entry.Status];
            row.JoinTime = present ? row.JoinTime ?? now : null;
            row.DurationMinutes = null; row.Remarks = Remark;
            result.Marked++;
        }
        await db.SaveChangesAsync();
        var summary = JsonSerializer.Serialize(new { Entries = entries.Select(x => new { x.EmployeeId, x.Status }), result.Marked, result.JoinedOnline, result.AlreadyClosed, result.NeedsReview });
        var clock = now.ToString("O", CultureInfo.InvariantCulture);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId","EntityName","EntityId","ActionType","OldValue","NewValue","ChangedBy","ChangedOn","Remarks")
            VALUES ({id},'MeetingAttendance',{id},'RollCallTaken',NULL,CAST({summary} AS jsonb),{access.EmployeeId},CAST({clock} AS timestamp without time zone),{$"Roll call: {result.Marked} recorded."})
            """);
        await transaction.CommitAsync();
        return result;
    }

    // Saves reviewed outcomes for many people in one transaction: if any one is refused, none are saved.
    public async Task<int> ReviewManyAsync(long id, ReviewManyRequest request)
    {
        var entries = request.Entries.GroupBy(x => x.EmployeeId).Select(x => x.Last()).ToList();
        var names = await db.Database.SqlQuery<NameRow>($"""
            SELECT "EmployeeId", "EmployeeName" FROM "Employees" WHERE "EmployeeId" = ANY({entries.Select(x => x.EmployeeId).ToArray()})
            """).ToDictionaryAsync(x => x.EmployeeId, x => x.EmployeeName);
        await using var transaction = await db.Database.BeginTransactionAsync();
        foreach (var entry in entries)
        {
            var single = new AttendanceCorrectionRequest
            {
                Version = entry.Version, SourceToken = entry.SourceToken, Reason = request.Reason, Confirmed = request.Confirmed,
                AttendanceStatusId = entry.AttendanceStatusId, DurationMinutes = entry.DurationMinutes
            };
            var who = names.GetValueOrDefault(entry.EmployeeId, "One person");
            try { await corrections.SaveAsync(id, entry.EmployeeId, single, false); }
            catch (RequestValidationException error) { throw new RequestValidationException($"{who}: {error.Message} Nothing was saved."); }
            catch (RequestConflictException error) { throw new RequestConflictException($"{who}: {error.Message} Nothing was saved."); }
        }
        await transaction.CommitAsync();
        return entries.Count;
    }

    public sealed class NameRow { public int EmployeeId { get; set; } public string EmployeeName { get; set; } = ""; }
}

public sealed class RollCallResult
{
    public int Marked { get; set; }
    public int JoinedOnline { get; set; }
    public int AlreadyClosed { get; set; }
    public int NeedsReview { get; set; }
}
