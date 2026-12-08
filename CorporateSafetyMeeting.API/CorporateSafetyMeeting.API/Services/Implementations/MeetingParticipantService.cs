using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class MeetingParticipantService(ApplicationDbContext context, CorporateSafetyMeeting.API.Auth.MeetingAccess access) : IMeetingParticipantService
{
    // Keep historical lookup names readable even when the master record is retired.
    private IQueryable<MeetingParticipantResponse> Read() => context.Database.SqlQuery<MeetingParticipantResponse>($"""
        SELECT p.*, o."MeetingCode", s."Title" AS "MeetingTitle",
               COALESCE(e."EmployeeName", '') AS "EmployeeName", COALESCE(e."EmployeeCode", '') AS "EmployeeCode",
               r."RoleName" AS "ParticipantRoleName", i."StatusName" AS "InvitationStatusName",
               a."StatusName" AS "AttendanceStatusName"
        FROM "MeetingParticipant" p
        JOIN "MeetingOccurrence" o ON o."MeetingOccurrenceId" = p."MeetingOccurrenceId"
        JOIN "MeetingSeries" s ON s."MeetingSeriesId" = o."MeetingSeriesId"
        JOIN "Employees" e ON e."EmployeeId" = p."EmployeeId"
        JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = p."ParticipantRoleId"
        JOIN "InvitationStatusMaster" i ON i."InvitationStatusId" = p."InvitationStatusId"
        LEFT JOIN "AttendanceStatusMaster" a ON a."AttendanceStatusId" = p."AttendanceStatusId"
        """);

    public Task<List<MeetingParticipantResponse>> GetAllAsync() =>
        Read().Where(x => x.IsDeleted == 'N' && access.ManagedOccurrences().Contains(x.MeetingOccurrenceId)).OrderByDescending(x => x.CreatedOn).ThenBy(x => x.MeetingParticipantId).ToListAsync();

    public Task<MeetingParticipantResponse?> GetByIdAsync(long id) =>
        Read().FirstOrDefaultAsync(x => x.MeetingParticipantId == id && x.IsDeleted == 'N');

    public async Task<List<MeetingParticipantResponse>> GetByOccurrenceIdAsync(long meetingOccurrenceId, bool includeRemoved = false)
    {
        if (!await context.MeetingOccurrences.AnyAsync(x => x.MeetingOccurrenceId == meetingOccurrenceId))
            throw new RequestValidationException("Select an existing meeting occurrence.");
        return await Read().Where(x => x.MeetingOccurrenceId == meetingOccurrenceId && (includeRemoved || x.IsDeleted == 'N'))
            .OrderBy(x => x.EmployeeName).ThenBy(x => x.MeetingParticipantId).ToListAsync();
    }

    public async Task<MeetingParticipantResponse> CreateAsync(CreateMeetingParticipantRequest request)
    {
        await using var transaction = await context.Database.BeginTransactionAsync();
        await LockOccurrenceAsync(request.MeetingOccurrenceId);
        await ValidateSelectionsAsync(request);
        await ValidateEmployeeAsync(request.CreatedBy, "Recorded by");
        var previous = await context.MeetingParticipants.FirstOrDefaultAsync(x =>
            x.MeetingOccurrenceId == request.MeetingOccurrenceId && x.EmployeeId == request.EmployeeId);
        if (previous is not null)
            throw new RequestConflictException(previous.IsDeleted == 'Y'
                ? "This employee was removed from the meeting. Use Restore in the removed participants list to keep their original record."
                : "This employee is already a participant in this meeting.");
        var entity = new MeetingParticipant
        {
            MeetingOccurrenceId = request.MeetingOccurrenceId, EmployeeId = request.EmployeeId,
            CreatedBy = request.CreatedBy, CreatedOn = UtcClock(), IsDeleted = 'N'
        };
        Apply(entity, request);
        context.MeetingParticipants.Add(entity);
        await context.SaveChangesAsync();
        await transaction.CommitAsync();
        return await GetByIdAsync(entity.MeetingParticipantId)
            ?? throw new InvalidOperationException("Unable to retrieve the participant after creation.");
    }

    public async Task<bool> UpdateAsync(long id, CreateMeetingParticipantRequest request)
    {
        await using var transaction = await context.Database.BeginTransactionAsync();
        var entity = await FindLockedAsync(id);
        if (entity is null || entity.IsDeleted != 'N') return false;
        if (entity.MeetingOccurrenceId != request.MeetingOccurrenceId || entity.EmployeeId != request.EmployeeId)
            throw new RequestValidationException("A participant's meeting and employee cannot be changed. Remove this participant and add a separate record instead.");
        await ValidateSelectionsAsync(request, entity);
        await ValidateEmployeeAsync(request.ModifiedBy ?? 0, "Modified by");
        Apply(entity, request);
        entity.ModifiedBy = request.ModifiedBy;
        entity.ModifiedOn = UtcClock();
        await context.SaveChangesAsync();
        await transaction.CommitAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(long id, int deletedBy)
    {
        await using var transaction = await context.Database.BeginTransactionAsync();
        var entity = await FindLockedAsync(id);
        if (entity is null || entity.IsDeleted != 'N') return false;
        await ValidateEmployeeAsync(deletedBy, "Removed by");
        entity.IsDeleted = 'Y';
        entity.DeletedBy = deletedBy;
        entity.DeletedOn = UtcClock();
        entity.DeleteReason = "Removed from the participant list";
        await context.SaveChangesAsync();
        await transaction.CommitAsync();
        return true;
    }

    public async Task<MeetingParticipantResponse?> RestoreAsync(long id, int modifiedBy)
    {
        await using var transaction = await context.Database.BeginTransactionAsync();
        var entity = await FindLockedAsync(id);
        if (entity is null) return null;
        await ValidateEmployeeAsync(modifiedBy, "Restored by");
        await ValidateEmployeeAsync(entity.EmployeeId, "Participant");
        if (entity.IsDeleted != 'Y') throw new RequestConflictException("This participant is already active. Refresh the list.");
        // Restore identity, configuration and attendance; retain last-removal audit fields.
        entity.IsDeleted = 'N';
        entity.ModifiedBy = modifiedBy;
        entity.ModifiedOn = UtcClock();
        await context.SaveChangesAsync();
        await transaction.CommitAsync();
        return await GetByIdAsync(id);
    }

    private async Task LockOccurrenceAsync(long id)
    {
        var rows = await context.MeetingOccurrences.FromSqlInterpolated($"""
            SELECT * FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId" = {id} FOR UPDATE
            """).ToListAsync();
        await access.RequireOccurrence(id, "manage");
        if (rows.Count == 0) throw new RequestValidationException("Select an existing meeting occurrence.");
    }

    private async Task<MeetingParticipant?> FindLockedAsync(long id)
    {
        var original = await context.MeetingParticipants.AsNoTracking().FirstOrDefaultAsync(x => x.MeetingParticipantId == id);
        if (original is null) return null;
        await LockOccurrenceAsync(original.MeetingOccurrenceId);
        var entity = await context.MeetingParticipants.FirstOrDefaultAsync(x => x.MeetingParticipantId == id);
        if (entity is not null && entity.MeetingOccurrenceId != original.MeetingOccurrenceId)
            throw new RequestConflictException("The participant changed. Refresh and retry.");
        return entity;
    }

    private async Task ValidateEmployeeAsync(int id, string field)
    {
        if (!await context.Database.SqlQuery<int>($"""
            SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId" = {id} AND "IsDeleted" = 'N'
            """).AnyAsync()) throw new RequestValidationException($"{field} must identify an active employee.");
    }

    private async Task ValidateSelectionsAsync(CreateMeetingParticipantRequest request, MeetingParticipant? existing = null)
    {
        if(existing is not null && existing.InvitationStatusId != request.InvitationStatusId &&
            await context.Database.SqlQuery<long>($"""SELECT "Id" AS "Value" FROM "MeetingInvitationRecipient" WHERE "MeetingParticipantId"={existing.MeetingParticipantId}""").AnyAsync())
            throw new RequestConflictException("This participant has published invitations. Responses must be made from their inbox, not overwritten through participant editing.");
        // Unchanged retired selections remain historical; new assignments must be active.
        if (existing is null) await ValidateEmployeeAsync(request.EmployeeId, "Participant");
        if (existing?.ParticipantRoleId != request.ParticipantRoleId && !await context.Database.SqlQuery<int>($"""
            SELECT "ParticipantRoleId" AS "Value" FROM "ParticipantRoleMaster"
            WHERE "ParticipantRoleId" = {request.ParticipantRoleId} AND "IsDeleted" = 'N'
            """).AnyAsync()) throw new RequestValidationException("Select an active participant role.");
        if (existing?.InvitationStatusId != request.InvitationStatusId && !await context.Database.SqlQuery<int>($"""
            SELECT "InvitationStatusId" AS "Value" FROM "InvitationStatusMaster"
            WHERE "InvitationStatusId" = {request.InvitationStatusId} AND "IsDeleted" = 'N'
            """).AnyAsync()) throw new RequestValidationException("Select an active invitation status.");
        if (request.AttendanceStatusId.HasValue && existing?.AttendanceStatusId != request.AttendanceStatusId &&
            !await context.AttendanceStatuses.AnyAsync(x => x.AttendanceStatusId == request.AttendanceStatusId && x.IsDeleted == 'N'))
            throw new RequestValidationException("Select an active attendance status or leave it unrecorded.");
    }

    private static void Apply(MeetingParticipant entity, CreateMeetingParticipantRequest request)
    {
        entity.ParticipantRoleId = request.ParticipantRoleId;
        entity.InvitationStatusId = request.InvitationStatusId;
        entity.AttendanceStatusId = request.AttendanceStatusId;
        entity.IsRequired = request.IsRequired;
        entity.Remarks = string.IsNullOrWhiteSpace(request.Remarks) ? null : request.Remarks.Trim();
    }

    // Existing audit columns have no zone. Store UTC clocks without database session conversion.
    private static DateTime UtcClock() => DateTime.SpecifyKind(DateTime.UtcNow, DateTimeKind.Unspecified);
}
