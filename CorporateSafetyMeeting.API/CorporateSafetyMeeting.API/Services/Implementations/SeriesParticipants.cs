using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// Adding people to meetings in bulk. Shared by generation (series default list, Database/018-series-participants.sql),
// the one-page planner and the participants page. Call inside a transaction that already holds the series or
// meeting lock. New people start with invitation status Pending; nothing is sent.
internal static class SeriesParticipants
{
    public sealed record Person(int EmployeeId, int ParticipantRoleId, char IsRequired);
    public sealed record Outcome(int Added, int Restored, int AlreadyListed);

    // Adds the series' default people (active employees, active roles) to newly generated meetings.
    public static async Task AddDefaultsAsync(ApplicationDbContext db, long seriesId, long[] occurrenceIds, int actor)
    {
        if (occurrenceIds.Length == 0) return;
        var people = await db.Database.SqlQuery<DefaultRow>($"""
            SELECT d."EmployeeId", d."ParticipantRoleId", d."IsRequired"
            FROM "MeetingSeriesParticipant" d
            JOIN "Employees" e ON e."EmployeeId" = d."EmployeeId" AND e."IsDeleted" = 'N'
            JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId" = d."ParticipantRoleId" AND r."IsDeleted" = 'N'
            WHERE d."MeetingSeriesId" = {seriesId}
            ORDER BY d."EmployeeId"
            """).ToListAsync();
        if (people.Count == 0) return;
        // The meetings were created in this transaction, so nobody is on them yet: insert in one batch.
        var pending = await PendingStatusId(db);
        var now = MeetingLifecycle.UtcNow();
        foreach (var id in occurrenceIds)
            foreach (var person in people)
                db.MeetingParticipants.Add(new MeetingParticipant
                {
                    MeetingOccurrenceId = id, EmployeeId = person.EmployeeId, ParticipantRoleId = person.ParticipantRoleId,
                    InvitationStatusId = pending, IsRequired = person.IsRequired, IsDeleted = 'N', CreatedBy = actor, CreatedOn = now
                });
        await db.SaveChangesAsync();
    }

    // Adds people to one meeting. People already on it are left unchanged. People removed from it earlier are
    // restored with their original record when restoreRemoved is set (an explicit choice), otherwise skipped.
    public static async Task<Outcome> AddAsync(ApplicationDbContext db, long occurrenceId, IReadOnlyList<Person> people, int actor, bool restoreRemoved)
    {
        var ids = people.Select(x => x.EmployeeId).ToArray();
        var existing = await db.MeetingParticipants.Where(x => x.MeetingOccurrenceId == occurrenceId && ids.Contains(x.EmployeeId)).ToListAsync();
        var byEmployee = existing.ToDictionary(x => x.EmployeeId);
        var pending = await PendingStatusId(db);
        var now = MeetingLifecycle.UtcNow();
        int added = 0, restored = 0, already = 0;
        foreach (var person in people)
        {
            if (byEmployee.TryGetValue(person.EmployeeId, out var row))
            {
                if (row.IsDeleted != 'Y') { already++; continue; }
                if (!restoreRemoved) continue;
                row.IsDeleted = 'N'; row.ModifiedBy = actor; row.ModifiedOn = now; restored++;
                continue;
            }
            db.MeetingParticipants.Add(new MeetingParticipant
            {
                MeetingOccurrenceId = occurrenceId, EmployeeId = person.EmployeeId, ParticipantRoleId = person.ParticipantRoleId,
                InvitationStatusId = pending, IsRequired = person.IsRequired, IsDeleted = 'N', CreatedBy = actor, CreatedOn = now
            });
            added++;
        }
        await db.SaveChangesAsync();
        return new Outcome(added, restored, already);
    }

    public static async Task<int> PendingStatusId(ApplicationDbContext db)
    {
        var ids = await db.Database.SqlQuery<int>($"""
            SELECT "InvitationStatusId" AS "Value" FROM "InvitationStatusMaster" WHERE "StatusName" = 'Pending' AND "IsDeleted" = 'N'
            """).ToListAsync();
        return ids.Count == 1 ? ids[0] : throw new RequestValidationException("Configure exactly one active \"Pending\" invitation status.");
    }

    public static async Task<int> RoleId(ApplicationDbContext db, string name)
    {
        var ids = await db.Database.SqlQuery<int>($"""
            SELECT "ParticipantRoleId" AS "Value" FROM "ParticipantRoleMaster" WHERE "RoleName" = {name} AND "IsDeleted" = 'N'
            """).ToListAsync();
        return ids.Count == 1 ? ids[0] : throw new RequestValidationException($"Configure exactly one active \"{name}\" participant role.");
    }

    public static async Task RequireActiveRole(ApplicationDbContext db, int roleId)
    {
        if (!await db.Database.SqlQuery<int>($"""
            SELECT "ParticipantRoleId" AS "Value" FROM "ParticipantRoleMaster" WHERE "ParticipantRoleId" = {roleId} AND "IsDeleted" = 'N'
            """).AnyAsync()) throw new RequestValidationException("Select an active participant role.");
    }

    public static async Task RequireActiveEmployees(ApplicationDbContext db, int[] ids)
    {
        var distinct = ids.Distinct().ToArray();
        var found = await db.Database.SqlQuery<int>($"""
            SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId" = ANY({distinct}) AND "IsDeleted" = 'N'
            """).ToListAsync();
        if (found.Count != distinct.Length)
            throw new RequestValidationException("One or more selected people are not active employees. Refresh the list and choose again.");
    }

    public sealed class DefaultRow
    {
        public int EmployeeId { get; set; }
        public int ParticipantRoleId { get; set; }
        public char IsRequired { get; set; }
    }
}
