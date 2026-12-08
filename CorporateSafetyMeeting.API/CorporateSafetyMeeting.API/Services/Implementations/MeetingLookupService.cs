using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class MeetingLookupService(ApplicationDbContext context) : IMeetingLookupService
{
    public Task<List<NamedMeetingLookupResponse>> GetParticipantRolesAsync() =>
        context.Database.SqlQuery<NamedMeetingLookupResponse>($"""
            SELECT "ParticipantRoleId" AS "Id", "RoleName" AS "Name"
            FROM "ParticipantRoleMaster" WHERE "IsDeleted" = 'N' ORDER BY "RoleName"
            """).ToListAsync();

    public Task<List<NamedMeetingLookupResponse>> GetInvitationStatusesAsync() =>
        context.Database.SqlQuery<NamedMeetingLookupResponse>($"""
            SELECT "InvitationStatusId" AS "Id", "StatusName" AS "Name"
            FROM "InvitationStatusMaster" WHERE "IsDeleted" = 'N' ORDER BY "StatusName"
            """).ToListAsync();

    public Task<List<NamedMeetingLookupResponse>> GetAttendanceStatusesAsync() =>
        context.AttendanceStatuses.AsNoTracking().Where(x => x.IsDeleted == 'N').OrderBy(x => x.StatusName)
            .Select(x => new NamedMeetingLookupResponse { Id = x.AttendanceStatusId, Name = x.StatusName }).ToListAsync();

    public Task<List<RecurrenceFrequencyLookupResponse>> GetRecurrenceFrequenciesAsync()
    {
        // Only offer frequencies implemented by the generator; do not assume master IDs.
        string[] supported = ["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"];
        return context.RecurrenceFrequencies.AsNoTracking()
            .Where(x => x.IsDeleted == 'N' && supported.Contains(x.FrequencyName.Trim().ToUpper()))
            .OrderBy(x => x.RecurrenceFrequencyId)
            .Select(x => new RecurrenceFrequencyLookupResponse
            {
                RecurrenceFrequencyId = x.RecurrenceFrequencyId,
                FrequencyName = x.FrequencyName.Trim()
            }).ToListAsync();
    }

    public async Task<List<EmployeeLookupResponse>> GetEmployeesAsync(long? facilityId=null,bool includeDescendants=true)
    {
        if(facilityId is <=0)throw new CorporateSafetyMeeting.API.Common.RequestValidationException("Choose a valid facility.");
        var choices=await FacilityIntegrationService.Options(context);
        if(facilityId.HasValue&&!choices.Facilities.Any(f=>f.Id==facilityId))throw new CorporateSafetyMeeting.API.Common.RequestValidationException("Choose an existing facility.");
        var ids=choices.Facilities.Where(f=>f.Active&&(!facilityId.HasValue||f.Id==facilityId||includeDescendants&&f.AncestorIds.Contains(facilityId.Value))).Select(f=>f.Id).ToHashSet();
        var rows=await
        // The existing Employees table is not an EF entity. Return only selection fields.
        context.Database.SqlQuery<EmployeeLookupResponse>($"""
            SELECT "EmployeeId", COALESCE("EmployeeName", '') AS "EmployeeName",
                   COALESCE("EmployeeCode", '') AS "EmployeeCode",
                   ARRAY(SELECT "FacilityId" FROM "EmployeeFacilityAssignment" a WHERE a."EmployeeId"="Employees"."EmployeeId" AND a."Active" ORDER BY "FacilityId") AS "FacilityIds"
            FROM "Employees" WHERE "IsDeleted" = 'N'
            ORDER BY "EmployeeName", "EmployeeCode", "EmployeeId"
            """).ToListAsync();
        foreach(var row in rows)row.FacilityIds=row.FacilityIds.Where(ids.Contains).ToArray();
        return facilityId.HasValue?rows.Where(r=>r.FacilityIds.Length>0).ToList():rows;
    }
}
