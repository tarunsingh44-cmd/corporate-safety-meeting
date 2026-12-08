using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class AttendanceCorrectionService(ApplicationDbContext db, MeetingAccess access)
{
    private static readonly string[] Names = ["Present", "Late", "Absent", "Excused"];
    internal IQueryable<AttendanceCorrectionRow> Read(long id) => db.Database.SqlQuery<AttendanceCorrectionRow>($"""
        SELECT c.*, c.xmin::text AS "Version", e."EmployeeName" AS "ChangedByName", c."Evidence"::text AS "SourceJson"
        FROM "MeetingAttendanceCorrection" c JOIN "Employees" e ON e."EmployeeId"=c."ChangedBy"
        WHERE c."MeetingOccurrenceId"={id}
        """);
    internal async Task<List<AttendanceCorrectionStatus>> Statuses()
    {
        var rows = await db.Database.SqlQuery<AttendanceCorrectionStatus>($"""
            SELECT "AttendanceStatusId", "StatusName" FROM "AttendanceStatusMaster" WHERE "IsDeleted"='N'
            """).Where(x => Names.Contains(x.StatusName)).ToListAsync();
        // Ambiguous master names must not silently select an arbitrary status.
        return rows.GroupBy(x => x.StatusName).Where(x => x.Count() == 1).Select(x => x.Single()).OrderBy(x => Array.IndexOf(Names, x.StatusName)).ToList();
    }
    internal static bool Completed(MeetingOccurrence m) => m.MeetingStatus?.IsDeleted == 'N' && m.MeetingStatus.StatusName == "Completed" &&
        m.ActualStartDateTime.HasValue && m.ActualEndDateTime.HasValue && m.ActualEndDateTime >= m.ActualStartDateTime &&
        m.ActualEndDateTime <= MeetingLifecycle.UtcNow() && !m.CancelledBy.HasValue && !m.CancelledOn.HasValue && string.IsNullOrEmpty(m.CancellationReason);
    internal static int MaxMinutes(MeetingOccurrence m) => m.ActualStartDateTime.HasValue && m.ActualEndDateTime.HasValue ?
        (int)Math.Clamp(Math.Floor((m.ActualEndDateTime.Value - m.ActualStartDateTime.Value).TotalMinutes), 0, int.MaxValue) : 0;
    internal Task<bool> OpenVisits(long id) => (from v in db.AttendanceIntervals join a in db.MeetingAttendances on v.MeetingAttendanceId equals a.MeetingAttendanceId
        where a.MeetingOccurrenceId == id && v.LeftOn == null select v.Id).AnyAsync();

    // A deterministic snapshot detects evidence changes between viewing and saving, and after approval.
    // It contains no legacy private notes or connection/session identifiers. Assignment changes do not erase history.
    internal async Task<Dictionary<int, AttendanceCorrectionSource>> Sources(long id, int[] employeeIds)
    {
        var rows = await db.Database.SqlQuery<AttendanceCorrectionSource>($"""
            SELECT e."EmployeeId", jsonb_build_object('Start',o."ActualStartDateTime",'End',o."ActualEndDateTime",
              'Records',COALESCE((SELECT jsonb_agg(jsonb_build_object('Id',a."MeetingAttendanceId",'Version',a.xmin::text,
                'StatusId',a."AttendanceStatusId",'Status',s."StatusName",'Joined',a."JoinTime",'Left',a."LeaveTime",'Minutes',a."DurationMinutes") ORDER BY a."MeetingAttendanceId")
                FROM "MeetingAttendance" a JOIN "AttendanceStatusMaster" s ON s."AttendanceStatusId"=a."AttendanceStatusId"
                WHERE a."MeetingOccurrenceId"=o."MeetingOccurrenceId" AND a."EmployeeId"=e."EmployeeId"),'[]'::jsonb),
              'Visits',COALESCE((SELECT jsonb_agg(jsonb_build_object('Id',v."Id",'AttendanceId',v."MeetingAttendanceId",'Version',v.xmin::text,
                'Joined',v."JoinedOn",'Left',v."LeftOn",'LastSeen',v."LastSeenOn",'Reason',v."CloseReason") ORDER BY v."Id")
                FROM "MeetingAttendanceInterval" v JOIN "MeetingAttendance" a ON a."MeetingAttendanceId"=v."MeetingAttendanceId"
                WHERE a."MeetingOccurrenceId"=o."MeetingOccurrenceId" AND a."EmployeeId"=e."EmployeeId"),'[]'::jsonb))::text AS "SourceJson"
            FROM "Employees" e CROSS JOIN "MeetingOccurrence" o WHERE o."MeetingOccurrenceId"={id}
            """).Where(x => employeeIds.Contains(x.EmployeeId)).ToListAsync();
        return rows.ToDictionary(x => x.EmployeeId);
    }
    internal static AttendanceCorrectionResponse Response(AttendanceCorrectionRow row, AttendanceCorrectionSource source) =>
        new(row.Id, row.Revision, row.Version, row.State, row.AttendanceStatusId, row.StatusName, row.DurationMinutes,
            row.Reason, row.ChangedByName, DateTime.SpecifyKind(row.ChangedOn, DateTimeKind.Utc), row.SourceToken != source.Token);

    public async Task<AttendanceCorrectionResponse> SaveAsync(long id, int employeeId, AttendanceCorrectionRequest request, bool withdraw)
    {
        // Joins the caller's transaction when several outcomes are saved together (RollCallService.ReviewManyAsync).
        await using var tx = await AmbientTransaction.BeginAsync(db);
        await WriteLocks.Employees(db);
        var series = await db.MeetingOccurrences.Where(x => x.MeetingOccurrenceId == id).Select(x => (long?)x.MeetingSeriesId).SingleOrDefaultAsync();
        if (!series.HasValue) throw new MeetingAccessException(404);
        await MeetingSeriesLock.AcquireAsync(db, series.Value);
        var meeting = await MeetingLifecycle.LockAsync(db, id) ?? throw new MeetingAccessException(404);
        await access.RequireOccurrence(id, "manage");
        if (!Completed(meeting) || await OpenVisits(id)) throw new RequestConflictException("Review attendance only after a valid Completed meeting has no open room visits. Closed meetings are read-only.");
        var row = await Read(id).SingleOrDefaultAsync(x => x.EmployeeId == employeeId);
        var eligible = row is not null || await db.MeetingAttendances.AnyAsync(x => x.MeetingOccurrenceId == id && x.EmployeeId == employeeId) ||
            await db.MeetingParticipants.AnyAsync(x => x.MeetingOccurrenceId == id && x.EmployeeId == employeeId && x.IsDeleted == 'N');
        if (!eligible) throw new MeetingAccessException(404);
        if (row?.Version != request.Version || row is null && request.Version is not null)
            throw new RequestConflictException("This reviewed outcome changed. Refresh attendance before trying again.");
        var source = (await Sources(id, [employeeId]))[employeeId];
        if (source.Token != request.SourceToken) throw new RequestConflictException("The original attendance changed. Refresh and review the evidence again before saving.");
        var reason = request.Reason?.Trim();
        if (!request.Confirmed || string.IsNullOrWhiteSpace(reason) || reason.Length > 500)
            throw new RequestValidationException("Confirm your review and enter a reason of 1 to 500 characters.");
        if (withdraw && (row is null || row.State != "Approved")) throw new RequestConflictException("Only an approved outcome can be withdrawn.");
        var statuses = await Statuses();
        var status = statuses.SingleOrDefault(x => x.AttendanceStatusId == request.AttendanceStatusId);
        if (!withdraw && status is null) throw new RequestValidationException("Select an available Present, Late, Absent or Excused status.");
        var statusId = withdraw ? row!.AttendanceStatusId : status!.AttendanceStatusId;
        var statusName = withdraw ? row!.StatusName : status!.StatusName;
        var minutes = withdraw ? row!.DurationMinutes : request.DurationMinutes;
        if (!withdraw && (minutes < 0 || minutes > MaxMinutes(meeting) || statusName is "Absent" or "Excused" && minutes.HasValue))
            throw new RequestValidationException("Present or Late duration must be within the actual meeting length. Leave duration empty for Absent or Excused.");
        if (row?.Revision == int.MaxValue) throw new RequestConflictException("This record has reached its revision limit.");
        var revision = (row?.Revision ?? 0) + 1;
        var state = withdraw ? "Withdrawn" : "Approved";
        var now = MeetingLifecycle.UtcNow();
        // Withdrawal preserves the evidence used for the previous approval; reapproval captures fresh evidence.
        var token = withdraw ? row!.SourceToken : source.Token;
        var evidence = withdraw ? row!.SourceJson : source.SourceJson;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAttendanceCorrection" ("MeetingOccurrenceId","EmployeeId","Revision","State","AttendanceStatusId","StatusName","DurationMinutes","Reason","ChangedBy","ChangedOn","SourceToken","Evidence")
            VALUES ({id},{employeeId},{revision},{state},{statusId},{statusName},{minutes},{reason},{access.EmployeeId},CAST({now.ToString("O")} AS timestamp without time zone),{token},CAST({evidence} AS jsonb))
            ON CONFLICT ("MeetingOccurrenceId","EmployeeId") DO UPDATE SET "Revision"=EXCLUDED."Revision","State"=EXCLUDED."State",
              "AttendanceStatusId"=EXCLUDED."AttendanceStatusId","StatusName"=EXCLUDED."StatusName","DurationMinutes"=EXCLUDED."DurationMinutes",
              "Reason"=EXCLUDED."Reason","ChangedBy"=EXCLUDED."ChangedBy","ChangedOn"=EXCLUDED."ChangedOn","SourceToken"=EXCLUDED."SourceToken","Evidence"=EXCLUDED."Evidence"
            """);
        var saved = await Read(id).SingleAsync(x => x.EmployeeId == employeeId);
        var before = row is null ? null : JsonSerializer.Serialize(row);
        var after = JsonSerializer.Serialize(saved);
        var action = withdraw ? "AttendanceReviewWithdrawn" : "AttendanceReviewed";
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId","EntityName","EntityId","ActionType","OldValue","NewValue","ChangedBy","ChangedOn","Remarks")
            VALUES ({id},'MeetingAttendanceCorrection',{saved.Id},{action},CAST({before} AS jsonb),CAST({after} AS jsonb),{access.EmployeeId},CAST({now.ToString("O")} AS timestamp without time zone),{reason})
            """);
        await tx.CommitAsync(); return Response(saved, source);
    }
    public async Task<AttendanceCorrectionHistoryPage> HistoryAsync(long id, int employeeId, long? beforeId)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
        await access.RequireOccurrence(id);
        if (employeeId != access.EmployeeId && !await access.CanReviewAttendance(id)) throw new MeetingAccessException(404);
        var row = await Read(id).SingleOrDefaultAsync(x => x.EmployeeId == employeeId) ?? throw new MeetingAccessException(404);
        var rows = await db.Database.SqlQuery<AttendanceCorrectionHistory>($"""
            SELECT a."MeetingAuditLogId" AS "Id", (a."NewValue"->>'Revision')::integer AS "Revision",
              a."NewValue"->>'State' AS "State",a."NewValue"->>'StatusName' AS "StatusName",
              (a."NewValue"->>'DurationMinutes')::integer AS "DurationMinutes",a."NewValue"->>'Reason' AS "Reason",
              a."NewValue"->>'ChangedByName' AS "ChangedByName",a."ChangedOn"
            FROM "MeetingAuditLog" a WHERE a."EntityName"='MeetingAttendanceCorrection' AND a."EntityId"={row.Id} AND a."MeetingOccurrenceId"={id}
            """).Where(x => !beforeId.HasValue || x.Id < beforeId.Value).OrderByDescending(x => x.Id).Take(21).ToListAsync();
        var items = rows.Take(20).Select(x => x with { ChangedOn = DateTime.SpecifyKind(x.ChangedOn, DateTimeKind.Utc) }).ToList();
        await tx.CommitAsync(); return new(items, rows.Count > 20 ? items[^1].Id : null);
    }
}

internal sealed class AttendanceCorrectionSource
{
    public int EmployeeId { get; set; }
    public string SourceJson { get; set; } = "";
    public string Token => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(SourceJson)));
}
internal sealed class AttendanceCorrectionRow
{
    public long Id { get; set; }
    public long MeetingOccurrenceId { get; set; }
    public int EmployeeId { get; set; }
    public int Revision { get; set; }
    public string Version { get; set; } = "";
    public string State { get; set; } = "";
    public int AttendanceStatusId { get; set; }
    public string StatusName { get; set; } = "";
    public int? DurationMinutes { get; set; }
    public string Reason { get; set; } = "";
    public int ChangedBy { get; set; }
    public DateTime ChangedOn { get; set; }
    public string ChangedByName { get; set; } = "";
    public string SourceToken { get; set; } = "";
    public string SourceJson { get; set; } = "";
}
