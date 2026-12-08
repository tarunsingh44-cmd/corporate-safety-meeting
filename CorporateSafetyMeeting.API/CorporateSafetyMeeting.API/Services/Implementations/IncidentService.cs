using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// Incident reports are raw-SQL tables (Database/016 and 020), following the Employees pattern. Injury details are
// sensitive, so who sees what is narrow:
//   * administrators see and manage every report;
//   * organizers see and manage reports of their own facilities (their assignments and everything below them);
//   * everyone sees reports they filed, recorded or are named in.
// Reports move Open → Under review → Closed (with an outcome). The reporter may correct a report while it is Open;
// after that, the people who manage it may, until it is closed. Every change is kept in IncidentHistory.
public sealed class IncidentService(ApplicationDbContext db, MeetingAccess access)
{
    public const string ReviewMeetingType = "Incident Review Meeting";
    public static readonly string[] IncidentTypes = ["Injury", "Near miss", "Property damage", "Environmental", "Fire", "Unsafe condition", "Other"];
    public static readonly string[] Severities = ["Low", "Medium", "High", "Critical"];
    public static readonly string[] Statuses = ["Open", "Under review", "Closed"];

    private bool IsPlanner => access.IsAdministrator || access.IsOrganizer;

    public async Task<IncidentOptionsResponse> Options()
    {
        var planner = IsPlanner;
        // Names and codes let anyone name a witness; departments are only shown to planners.
        var people = await db.Database.SqlQuery<IncidentPersonOption>($"""
            SELECT "EmployeeId", "EmployeeName", "EmployeeCode", CASE WHEN {planner} THEN "Department" END AS "Department"
            FROM "Employees" WHERE "IsDeleted" = 'N' ORDER BY "EmployeeName", "EmployeeCode", "EmployeeId"
            """).ToListAsync();
        var modes = planner
            ? await db.MeetingModesMasters.AsNoTracking().Where(x => x.IsDeleted == 'N').OrderBy(x => x.MeetingModeId)
                .Select(x => new NamedMeetingLookupResponse { Id = x.MeetingModeId, Name = x.MeetingModeName }).ToListAsync()
            : [];
        var facilities = (await FacilityIntegrationService.Options(db)).Facilities.Where(f => f.Active).Select(f => new IncidentFacilityOption(f.Id, f.Path)).ToList();
        return new IncidentOptionsResponse
        {
            IncidentTypes = [.. IncidentTypes], Severities = [.. Severities], Statuses = [.. Statuses], People = people, MeetingModes = modes,
            CurrentEmployeeId = access.EmployeeId, CanChooseReporter = planner, CanCreateMeeting = planner,
            ReviewMeetingTypeAvailable = await ReviewTypeId() is not null,
            Facilities = facilities, DefaultFacilityId = await PrimaryFacility(access.EmployeeId),
            ManagedFacilityIds = access.IsAdministrator ? null : access.IsOrganizer ? await ManagedFacilities() : []
        };
    }

    public async Task<List<IncidentResponse>> List() => await Read(null);

    public async Task<IncidentResponse?> Find(long id)
    {
        var incident = (await Read(id)).SingleOrDefault();
        if (incident is null) return null;
        var rows = await db.Database.SqlQuery<HistoryRow>($"""
            SELECT h."Id", h."Action", h."Note", h."Details"::text AS "Details", h."ChangedOn", e."EmployeeName" AS "ChangedByName"
            FROM "IncidentHistory" h JOIN "Employees" e ON e."EmployeeId" = h."ChangedBy"
            WHERE h."IncidentId" = {id} ORDER BY h."Id" DESC
            """).ToListAsync();
        incident.History = rows.Select(h => new IncidentHistoryResponse
        {
            Id = h.Id, Action = h.Action, Note = h.Note, ChangedByName = h.ChangedByName, ChangedOn = h.ChangedOn, Changes = ChangeList(h.Details)
        }).ToList();
        return incident;
    }

    private async Task<List<IncidentResponse>> Read(long? id)
    {
        var admin = access.IsAdministrator; var organizer = access.IsOrganizer; var me = access.EmployeeId;
        var any = !id.HasValue; var only = id ?? 0;
        var rows = await db.Database.SqlQuery<IncidentRow>($"""
            WITH RECURSIVE scope AS (
                SELECT a."FacilityId" AS "Id" FROM "EmployeeFacilityAssignment" a WHERE a."EmployeeId" = {me} AND a."Active" AND {organizer}
                UNION
                SELECT f."Id" FROM "Facility" f JOIN scope s ON f."ParentId" = s."Id"
            )
            SELECT i."IncidentId", i."Title", i."IncidentType", i."Severity", i."OccurredOn", i."Location",
                   i."Description", i."ImmediateAction", i."ReportedBy", r."EmployeeName" AS "ReportedByName",
                   r."EmployeeCode" AS "ReportedByCode", i."CreatedBy", i."CreatedOn", i."MeetingOccurrenceId",
                   o."MeetingCode", st."StatusName" AS "MeetingStatus", o."ScheduledStartDateTime" AS "MeetingStart",
                   i."FacilityId", i."Status", i."Outcome", i."ClosedOn", c."EmployeeName" AS "ClosedByName", i."ModifiedOn", i."Version",
                   ({admin} OR i."FacilityId" IN (SELECT "Id" FROM scope)) AS "Manageable"
            FROM "Incident" i
            JOIN "Employees" r ON r."EmployeeId" = i."ReportedBy"
            LEFT JOIN "Employees" c ON c."EmployeeId" = i."ClosedBy"
            LEFT JOIN "MeetingOccurrence" o ON o."MeetingOccurrenceId" = i."MeetingOccurrenceId"
            LEFT JOIN "MeetingStatusMaster" st ON st."MeetingStatusId" = o."MeetingStatusId"
            WHERE ({any} OR i."IncidentId" = {only})
              AND ({admin} OR i."FacilityId" IN (SELECT "Id" FROM scope) OR i."ReportedBy" = {me} OR i."CreatedBy" = {me}
                   OR EXISTS (SELECT 1 FROM "IncidentPerson" p WHERE p."IncidentId" = i."IncidentId" AND p."EmployeeId" = {me}))
            ORDER BY i."OccurredOn" DESC, i."IncidentId" DESC
            """).ToListAsync();
        var ids = rows.Select(x => x.IncidentId).ToArray();
        var people = ids.Length == 0 ? [] : await db.Database.SqlQuery<IncidentPersonRow>($"""
            SELECT p."IncidentId", p."EmployeeId", e."EmployeeName", e."EmployeeCode", p."Involvement"
            FROM "IncidentPerson" p JOIN "Employees" e ON e."EmployeeId" = p."EmployeeId"
            WHERE p."IncidentId" = ANY({ids})
            ORDER BY p."Involvement", e."EmployeeName", p."EmployeeId"
            """).ToListAsync();
        var tree = rows.Any(x => x.FacilityId.HasValue) ? await FacilityIntegrationService.Tree(db) : [];
        return rows.Select(x => new IncidentResponse
        {
            IncidentId = x.IncidentId, IncidentNumber = Number(x.IncidentId), Title = x.Title, IncidentType = x.IncidentType,
            Severity = x.Severity, OccurredOn = x.OccurredOn, Location = x.Location, Description = x.Description,
            ImmediateAction = x.ImmediateAction, ReportedBy = x.ReportedBy, ReportedByName = x.ReportedByName,
            ReportedByCode = x.ReportedByCode, CreatedOn = x.CreatedOn, MeetingOccurrenceId = x.MeetingOccurrenceId,
            MeetingCode = x.MeetingCode, MeetingStatus = x.MeetingStatus, MeetingStart = x.MeetingStart,
            FacilityId = x.FacilityId, FacilityPath = x.FacilityId is { } f && tree.Any(t => t.Id == f) ? FacilityService.Path(tree, f) : null,
            Status = x.Status, Outcome = x.Outcome, ClosedOn = x.ClosedOn, ClosedByName = x.ClosedByName, ModifiedOn = x.ModifiedOn, Version = x.Version,
            CanManage = x.Manageable,
            CanEdit = x.Status != "Closed" && (x.Manageable || (x.Status == "Open" && (x.ReportedBy == me || x.CreatedBy == me))),
            People = people.Where(p => p.IncidentId == x.IncidentId).Select(p => new IncidentPersonResponse
            {
                EmployeeId = p.EmployeeId, EmployeeName = p.EmployeeName, EmployeeCode = p.EmployeeCode, Involvement = p.Involvement
            }).ToList()
        }).ToList();
    }

    public async Task<IncidentResponse> Create(CreateIncidentRequest request)
    {
        var reporter = IsPlanner && request.ReportedBy.HasValue ? request.ReportedBy.Value : access.EmployeeId;
        var report = Validate(request, reporter);

        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.SharedAsync(db); // Waits while an employee is archived or the facility structure changes.
        await RequireActiveEmployees([reporter, .. report.Witnesses, .. report.Involved]);
        var facility = request.FacilityId ?? await PrimaryFacility(reporter);
        if (facility.HasValue) await FacilityIntegrationService.Snapshot(db, facility); // Active branch only.
        var now = Stamp(MeetingLifecycle.UtcNow());
        var id = (await db.Database.SqlQuery<long>($"""
            INSERT INTO "Incident" ("Title","IncidentType","Severity","OccurredOn","Location","Description","ImmediateAction","ReportedBy","CreatedBy","CreatedOn","FacilityId")
            VALUES ({report.Title},{report.Type},{report.Severity},CAST({Stamp(report.OccurredOn)} AS timestamp without time zone),{report.Location},{report.Description},
                    {report.Action},{reporter},{access.EmployeeId},CAST({now} AS timestamp without time zone),{facility})
            RETURNING "IncidentId" AS "Value"
            """).ToListAsync()).Single();
        await SavePeople(id, report);
        await History(id, "Reported", null, new { });
        await transaction.CommitAsync();
        return (await Find(id))!;
    }

    // Corrects a report. Returns null when it does not exist or is not visible to the caller.
    public async Task<IncidentResponse?> Update(long id, UpdateIncidentRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.SharedAsync(db);
        var current = await LockVisible(id);
        if (current is null) return null;
        if (current.Status == "Closed") throw new RequestConflictException("This incident is closed. Reopen it before changing the report.");
        if (!current.CanEdit)
            throw new MeetingAccessException(403, "The reporter can correct a report while it is Open. After that, safety administrators and the facility's organizers can.");
        RequireVersion(current, request.Version);
        var report = Validate(request, current.ReportedBy);
        await RequireActiveEmployees([.. report.Witnesses.Except(current.People.Select(p => p.EmployeeId)), .. report.Involved.Except(current.People.Select(p => p.EmployeeId))]);
        if (request.FacilityId != current.FacilityId)
        {
            if (request.FacilityId.HasValue) await FacilityIntegrationService.Snapshot(db, request.FacilityId);
            // Organizers hand a report only between facilities they look after, so it never slips out of their view mid-review.
            if (!access.IsAdministrator && current.CanManage && !(request.FacilityId is { } next && (await ManagedFacilities()).Contains(next)))
                throw new RequestValidationException("Choose one of the facilities you look after. A safety administrator can move the report elsewhere.");
        }

        var changes = new List<string>();
        void Compare(string name, object? before, object? after) { if (!Equals(before, after)) changes.Add(name); }
        Compare("Title", current.Title, report.Title); Compare("Type", current.IncidentType, report.Type); Compare("Severity", current.Severity, report.Severity);
        Compare("Date and time", current.OccurredOn, report.OccurredOn); Compare("Location", current.Location, report.Location);
        Compare("Description", current.Description, report.Description); Compare("Immediate action", current.ImmediateAction, report.Action);
        Compare("Facility", current.FacilityId, request.FacilityId);
        var witnesses = current.People.Where(p => p.Involvement == "Witness").Select(p => p.EmployeeId).Order().ToArray();
        var involved = current.People.Where(p => p.Involvement == "Involved").Select(p => p.EmployeeId).Order().ToArray();
        if (!witnesses.SequenceEqual(report.Witnesses.Order())) changes.Add("Witnesses");
        if (!involved.SequenceEqual(report.Involved.Order())) changes.Add("People involved");
        if (changes.Count == 0) { await transaction.CommitAsync(); return await Find(id); }

        var now = Stamp(MeetingLifecycle.UtcNow());
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "Incident" SET "Title" = {report.Title}, "IncidentType" = {report.Type}, "Severity" = {report.Severity},
                "OccurredOn" = CAST({Stamp(report.OccurredOn)} AS timestamp without time zone), "Location" = {report.Location},
                "Description" = {report.Description}, "ImmediateAction" = {report.Action}, "FacilityId" = {request.FacilityId},
                "ModifiedBy" = {access.EmployeeId}, "ModifiedOn" = CAST({now} AS timestamp without time zone), "Version" = "Version" + 1
            WHERE "IncidentId" = {id}
            """);
        if (changes.Contains("Witnesses") || changes.Contains("People involved"))
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"""DELETE FROM "IncidentPerson" WHERE "IncidentId" = {id}""");
            await SavePeople(id, report);
        }
        await History(id, "Edited", null, new { changed = changes });
        await transaction.CommitAsync();
        return await Find(id);
    }

    // Open → Under review → Closed, and back. Closing records the outcome; reopening a closed report needs a reason.
    public async Task<IncidentResponse?> ChangeStatus(long id, ChangeIncidentStatusRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.Employees(db);
        var current = await LockVisible(id);
        if (current is null) return null;
        if (!current.CanManage)
            throw new MeetingAccessException(403, "Only safety administrators and the organizers of this incident's facility can change its status.");
        RequireVersion(current, request.Version);
        var target = request.Status; var note = Clean(request.Note);
        if (target == current.Status) throw new RequestConflictException($"This incident is already {target}. Refresh the list.");
        if (target == "Closed" && note is null) throw new RequestValidationException("Describe the outcome before closing: what was found and what was done.");
        if (current.Status == "Closed" && note is null) throw new RequestValidationException("Give a reason for reopening this incident.");
        var closing = target == "Closed";
        var now = Stamp(MeetingLifecycle.UtcNow());
        var closedBy = closing ? access.EmployeeId : (int?)null; var closedOn = closing ? now : null; var outcome = closing ? note : null;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "Incident" SET "Status" = {target}, "Outcome" = {outcome}, "ClosedBy" = {closedBy},
                "ClosedOn" = CAST({closedOn} AS timestamp without time zone),
                "ModifiedBy" = {access.EmployeeId}, "ModifiedOn" = CAST({now} AS timestamp without time zone), "Version" = "Version" + 1
            WHERE "IncidentId" = {id}
            """);
        var action = closing ? "Closed" : target == "Under review" && current.Status == "Open" ? "Under review" : "Reopened";
        await History(id, action, note, new { from = current.Status, to = target });
        await transaction.CommitAsync();
        return await Find(id);
    }

    // Creates a one-off Incident Review Meeting (series + schedule + scheduled occurrence) with the chosen
    // participants in one transaction, at the incident's facility. Everything stays editable through the normal
    // meeting pages afterwards. An Open report moves to Under review.
    public async Task<IncidentMeetingResponse?> CreateMeeting(long id, CreateIncidentMeetingRequest request)
    {
        var actor = access.EmployeeId;
        var title = request.Title.Trim();
        var plan = new CreateMeetingScheduleRequest
        {
            MeetingSeriesId = 1, StartDate = request.Date, StartTime = request.StartTime, EndTime = request.EndTime,
            TimeZone = request.TimeZone, PhysicalLocation = Clean(request.PhysicalLocation), OnlineMeetingEnabled = 'Y'
        };
        var errors = new List<ValidationResult>();
        if (!Validator.TryValidateObject(plan, new ValidationContext(plan), errors, true))
            throw new RequestValidationException(string.Join(" ", errors.Select(error => error.ErrorMessage)));
        var zone = TimeZoneInfo.FindSystemTimeZoneById(plan.EffectiveTimeZone);
        var start = request.Date.ToDateTime(request.StartTime, DateTimeKind.Unspecified);
        var finish = request.Date.ToDateTime(request.EndTime, DateTimeKind.Unspecified);
        if (zone.IsInvalidTime(start) || zone.IsInvalidTime(finish) || zone.IsAmbiguousTime(start) || zone.IsAmbiguousTime(finish))
            throw new RequestValidationException($"That time is missing or ambiguous in {zone.Id} because of daylight saving. Choose another time.");
        if (TimeZoneInfo.ConvertTimeToUtc(finish, zone) <= DateTime.UtcNow)
            throw new RequestValidationException("Choose a meeting time that has not already ended.");

        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.SharedAsync(db);
        var incident = await LockVisible(id);
        if (incident is null) return null;
        if (!incident.CanManage)
            throw new MeetingAccessException(403, "Only safety administrators and the organizers of this incident's facility can arrange its review meeting.");
        if (incident.Status == "Closed") throw new RequestConflictException("This incident is closed. Reopen it before arranging a review meeting.");
        if (incident.MeetingOccurrenceId.HasValue && incident.MeetingStatus != "Cancelled")
            throw new RequestConflictException($"This incident already has review meeting {incident.MeetingCode}. Open that meeting to change its participants or agenda.");

        var typeId = await ReviewTypeId() ?? throw new RequestValidationException($"Add an active \"{ReviewMeetingType}\" meeting type before creating incident meetings.");
        var mode = await db.MeetingModesMasters.AsNoTracking().FirstOrDefaultAsync(x => x.MeetingModeId == request.MeetingModeId && x.IsDeleted == 'N')
            ?? throw new RequestValidationException("Choose an active meeting mode.");
        var modeName = mode.MeetingModeName.Trim().ToLowerInvariant();
        if (modeName is not ("online" or "physical" or "hybrid")) throw new RequestValidationException("Choose an Online, Physical or Hybrid meeting mode.");
        if (modeName != "online" && plan.PhysicalLocation is null)
            throw new RequestValidationException("Enter the meeting location for a physical or hybrid meeting.");

        var participants = request.ParticipantIds.Append(request.HostEmployeeId).Distinct().ToArray();
        await RequireActiveEmployees(participants);
        var hostRole = await LookupId("ParticipantRoleMaster", "Host");
        var participantRole = await LookupId("ParticipantRoleMaster", "Participant");
        var pending = await LookupId("InvitationStatusMaster", "Pending");
        var scheduled = await db.MeetingStatuses.AsNoTracking().Where(x => x.StatusName == "Scheduled" && x.IsDeleted == 'N')
            .Select(x => (int?)x.MeetingStatusId).SingleOrDefaultAsync() ?? throw new RequestValidationException("Configure exactly one active Scheduled meeting status.");
        var named = incident.People.ToDictionary(x => x.EmployeeId, x => x.Involvement);
        // The meeting belongs to the incident's facility, unless that branch has since been archived.
        var tree = await FacilityIntegrationService.Tree(db);
        var facility = incident.FacilityId is { } f && FacilityService.ActivePath(tree, f) ? incident.FacilityId : null;

        var series = new MeetingSeries
        {
            MeetingCodePrefix = "INC", Title = title, MeetingTypeId = typeId, MeetingModeId = mode.MeetingModeId,
            Description = $"Review of incident {Number(id)}: {incident.Title}", IsRecurring = 'N', IsActive = 'Y',
            FacilityId = facility, CreatedBy = actor, CreatedOn = DateTime.UtcNow
        };
        db.MeetingSeries.Add(series);
        await db.SaveChangesAsync();
        db.MeetingSchedules.Add(new MeetingSchedule
        {
            MeetingSeriesId = series.MeetingSeriesId, StartDate = request.Date, StartTime = request.StartTime, EndTime = request.EndTime,
            TimeZone = plan.EffectiveTimeZone, PhysicalLocation = plan.PhysicalLocation,
            OnlineMeetingEnabled = modeName == "physical" ? 'N' : 'Y', IsActive = 'Y'
        });
        var occurrence = new MeetingOccurrence
        {
            MeetingSeriesId = series.MeetingSeriesId, MeetingCode = Guid.NewGuid().ToString("N")[..30], OccurrenceDate = request.Date,
            ScheduledStartDateTime = start, ScheduledEndDateTime = finish, MeetingStatusId = scheduled,
            PhysicalLocation = plan.PhysicalLocation, TimeZone = plan.EffectiveTimeZone, CreatedBy = actor, CreatedOn = MeetingLifecycle.UtcNow()
        };
        FacilityIntegrationService.Apply(occurrence, await FacilityIntegrationService.Snapshot(db, facility));
        db.MeetingOccurrences.Add(occurrence);
        await db.SaveChangesAsync();
        occurrence.MeetingCode = "INC-" + occurrence.MeetingOccurrenceId.ToString("D6", CultureInfo.InvariantCulture);

        var clock = MeetingLifecycle.UtcNow();
        foreach (var employee in participants)
            db.MeetingParticipants.Add(new MeetingParticipant
            {
                MeetingOccurrenceId = occurrence.MeetingOccurrenceId, EmployeeId = employee,
                ParticipantRoleId = employee == request.HostEmployeeId ? hostRole : participantRole,
                InvitationStatusId = pending, IsRequired = 'Y', IsDeleted = 'N', CreatedBy = actor, CreatedOn = clock,
                Remarks = employee == incident.ReportedBy ? "Incident reporter"
                    : named.TryGetValue(employee, out var role) ? role == "Witness" ? "Incident witness" : "Involved in incident"
                    : null
            });
        await db.SaveChangesAsync();
        var now = Stamp(clock);
        var status = incident.Status == "Open" ? "Under review" : incident.Status;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "Incident" SET "MeetingOccurrenceId" = {occurrence.MeetingOccurrenceId}, "MeetingCreatedBy" = {actor},
                "MeetingCreatedOn" = CAST({now} AS timestamp without time zone), "Status" = {status}, "Version" = "Version" + 1
            WHERE "IncidentId" = {id}
            """);
        await History(id, "Review meeting", null, new { meetingCode = occurrence.MeetingCode, from = incident.Status, to = status });
        await transaction.CommitAsync();
        return new IncidentMeetingResponse
        {
            MeetingOccurrenceId = occurrence.MeetingOccurrenceId, MeetingCode = occurrence.MeetingCode, ParticipantCount = participants.Length
        };
    }

    // ---- helpers ----

    private sealed record Report(string Title, string Type, string Severity, DateTime OccurredOn, string? Location, string Description,
        string? Action, int[] Witnesses, int[] Involved);

    private static Report Validate(IncidentDetailsRequest request, int reporter)
    {
        var type = IncidentTypes.FirstOrDefault(x => x.Equals(request.IncidentType.Trim(), StringComparison.OrdinalIgnoreCase))
            ?? throw new RequestValidationException("Choose a listed incident type.");
        var severity = Severities.FirstOrDefault(x => x.Equals(request.Severity.Trim(), StringComparison.OrdinalIgnoreCase))
            ?? throw new RequestValidationException("Choose a listed severity.");
        if (request.OccurredOn.Kind != DateTimeKind.Unspecified)
            throw new RequestValidationException("Enter the incident date and time as a local clock value, without Z or a UTC offset.");
        if (request.OccurredOn.Year < 2000 || request.OccurredOn > DateTime.UtcNow.AddDays(1))
            throw new RequestValidationException("The incident date cannot be in the future.");
        var witnesses = request.WitnessIds.Distinct().Where(x => x != reporter).ToArray();
        var involved = request.InvolvedIds.Distinct().Where(x => x != reporter).ToArray();
        if (witnesses.Intersect(involved).Any())
            throw new RequestValidationException("List each person once: either as a witness or as involved.");
        return new(request.Title.Trim(), type, severity, request.OccurredOn, Clean(request.Location), request.Description.Trim(),
            Clean(request.ImmediateAction), witnesses, involved);
    }

    // Locks the report row, then reads it with the caller's visibility and rights. Null when missing or not visible.
    private async Task<IncidentResponse?> LockVisible(long id)
    {
        var exists = await db.Database.SqlQuery<long>($"""SELECT "IncidentId" AS "Value" FROM "Incident" WHERE "IncidentId" = {id} FOR UPDATE""").ToListAsync();
        return exists.Count == 0 ? null : (await Read(id)).SingleOrDefault();
    }

    private static void RequireVersion(IncidentResponse current, int version)
    {
        if (current.Version != version) throw new RequestConflictException("Someone changed this incident since you opened it. Refresh and try again.");
    }

    private async Task SavePeople(long id, Report report)
    {
        foreach (var (people, role) in new[] { (report.Witnesses, "Witness"), (report.Involved, "Involved") })
            foreach (var person in people)
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO "IncidentPerson" ("IncidentId","EmployeeId","Involvement") VALUES ({id},{person},{role})
                    """);
    }

    private Task History(long id, string action, string? note, object details)
    {
        var json = JsonSerializer.Serialize(details);
        var now = Stamp(MeetingLifecycle.UtcNow());
        return db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "IncidentHistory" ("IncidentId","Action","Note","Details","ChangedBy","ChangedOn")
            VALUES ({id},{action},{note},CAST({json} AS jsonb),{access.EmployeeId},CAST({now} AS timestamp without time zone))
            """);
    }

    private static List<string> ChangeList(string details)
    {
        using var json = JsonDocument.Parse(details);
        return json.RootElement.TryGetProperty("changed", out var changed) && changed.ValueKind == JsonValueKind.Array
            ? changed.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).ToList() : [];
    }

    private async Task<long?> PrimaryFacility(int employeeId) => (await db.Database.SqlQuery<long>($"""
        SELECT "FacilityId" AS "Value" FROM "EmployeeFacilityAssignment" WHERE "EmployeeId" = {employeeId} AND "Active" AND "IsPrimary"
        """).ToListAsync()).Select(x => (long?)x).FirstOrDefault();

    // The caller's facilities and everything below them.
    private Task<List<long>> ManagedFacilities() => db.Database.SqlQuery<long>($"""
        WITH RECURSIVE scope AS (
            SELECT a."FacilityId" AS "Id" FROM "EmployeeFacilityAssignment" a WHERE a."EmployeeId" = {access.EmployeeId} AND a."Active"
            UNION
            SELECT f."Id" FROM "Facility" f JOIN scope s ON f."ParentId" = s."Id"
        )
        SELECT "Id" AS "Value" FROM scope ORDER BY "Id"
        """).ToListAsync();

    private async Task<int?> ReviewTypeId()
    {
        var ids = await db.MeetingTypes.AsNoTracking().Where(x => x.MeetingTypeName == ReviewMeetingType && x.IsDeleted == 'N')
            .Select(x => x.MeetingTypeId).ToListAsync();
        return ids.Count == 1 ? ids[0] : null;
    }

    private async Task<int> LookupId(string table, string name)
    {
        var ids = table switch
        {
            "ParticipantRoleMaster" => await db.Database.SqlQuery<int>($"""
                SELECT "ParticipantRoleId" AS "Value" FROM "ParticipantRoleMaster" WHERE "RoleName" = {name} AND "IsDeleted" = 'N'
                """).ToListAsync(),
            _ => await db.Database.SqlQuery<int>($"""
                SELECT "InvitationStatusId" AS "Value" FROM "InvitationStatusMaster" WHERE "StatusName" = {name} AND "IsDeleted" = 'N'
                """).ToListAsync()
        };
        return ids.Count == 1 ? ids[0] : throw new RequestValidationException($"Configure exactly one active \"{name}\" value in {table}.");
    }

    private async Task RequireActiveEmployees(int[] ids)
    {
        var distinct = ids.Distinct().ToArray();
        if (distinct.Length == 0) return;
        var found = await db.Database.SqlQuery<int>($"""
            SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId" = ANY({distinct}) AND "IsDeleted" = 'N'
            """).ToListAsync();
        if (found.Count != distinct.Length)
            throw new RequestValidationException("One or more selected people are not active employees. Refresh the list and choose again.");
    }

    private static string Number(long id) => "INC-" + id.ToString("D6", CultureInfo.InvariantCulture);
    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static string Stamp(DateTime value) => value.ToString("O", CultureInfo.InvariantCulture);

    public sealed class IncidentRow
    {
        public long IncidentId { get; set; }
        public string Title { get; set; } = "";
        public string IncidentType { get; set; } = "";
        public string Severity { get; set; } = "";
        public DateTime OccurredOn { get; set; }
        public string? Location { get; set; }
        public string Description { get; set; } = "";
        public string? ImmediateAction { get; set; }
        public int ReportedBy { get; set; }
        public string ReportedByName { get; set; } = "";
        public string ReportedByCode { get; set; } = "";
        public int CreatedBy { get; set; }
        public DateTime CreatedOn { get; set; }
        public long? MeetingOccurrenceId { get; set; }
        public string? MeetingCode { get; set; }
        public string? MeetingStatus { get; set; }
        public DateTime? MeetingStart { get; set; }
        public long? FacilityId { get; set; }
        public string Status { get; set; } = "Open";
        public string? Outcome { get; set; }
        public DateTime? ClosedOn { get; set; }
        public string? ClosedByName { get; set; }
        public DateTime? ModifiedOn { get; set; }
        public int Version { get; set; }
        public bool Manageable { get; set; }
    }

    public sealed class IncidentPersonRow
    {
        public long IncidentId { get; set; }
        public int EmployeeId { get; set; }
        public string EmployeeName { get; set; } = "";
        public string EmployeeCode { get; set; } = "";
        public string Involvement { get; set; } = "";
    }

    public sealed class HistoryRow
    {
        public long Id { get; set; }
        public string Action { get; set; } = "";
        public string? Note { get; set; }
        public string Details { get; set; } = "{}";
        public DateTime ChangedOn { get; set; }
        public string ChangedByName { get; set; } = "";
    }
}
