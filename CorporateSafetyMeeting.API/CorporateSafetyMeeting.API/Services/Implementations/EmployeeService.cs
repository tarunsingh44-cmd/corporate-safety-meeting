using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class EmployeeService(AuthDbContext db, FacilityIntegrationService facilities)
{
    // Employees already exists outside the EF entity model. Do not recreate or replace that table.
    private IQueryable<EmployeeResponse> Read() => db.Database.SqlQueryRaw<EmployeeResponse>("""
        SELECT e."EmployeeId", e."EmployeeName", e."EmployeeCode", e."Email", e."PhoneNumber",
               e."Department", e."Designation", e."Plant", e."ReportingManager",
               (e."IsDeleted" = 'N') AS "IsActive", e.xmin::text AS "Version",
               a."Id" AS "AccountId", a."Username", a."Role" AS "AccountRole",
               a."Enabled" AS "AccountEnabled", a."MustChangePassword", COALESCE(a."Id" = 1, false) AS "IsOwner",
               (SELECT "FacilityId" FROM "EmployeeFacilityAssignment" WHERE "EmployeeId"=e."EmployeeId" AND "Active" AND "IsPrimary") AS "PrimaryFacilityId",
               ARRAY(SELECT "FacilityId" FROM "EmployeeFacilityAssignment" WHERE "EmployeeId"=e."EmployeeId" AND "Active" ORDER BY "FacilityId") AS "FacilityIds",
               (SELECT "Version" FROM "FacilityState" WHERE "Id"=1) AS "FacilityVersion"
        FROM "Employees" e LEFT JOIN "AppAccount" a ON a."EmployeeId" = e."EmployeeId"
        """);

    public async Task<List<EmployeeResponse>> List() { var rows=await Read().OrderBy(x => x.EmployeeName).ThenBy(x => x.EmployeeId).ToListAsync();await FacilityIntegrationService.EnrichEmployees(db,rows);return rows; }
    public async Task<EmployeeResponse?> Find(int id) {var row=await Read().SingleOrDefaultAsync(x => x.EmployeeId == id);if(row is not null)await FacilityIntegrationService.EnrichEmployees(db,[row]);return row;}

    private async Task<T> Write<T>(Func<Task<T>> action)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.Employees(db, exclusive: true); // Waits for running saves that use employees.
        await WriteLocks.Facilities(db);
        try
        {
            var result = await action();
            await transaction.CommitAsync();
            return result;
        }
        catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.UniqueViolation)
        { throw new RequestConflictException("An employee with this code already exists. Check active and archived employees."); }
    }

    private async Task UniqueCode(string code, int except = 0)
    {
        var normalized = code.ToUpperInvariant();
        if (await db.Database.SqlQuery<int>($"""
            SELECT "EmployeeId" AS "Value" FROM "Employees"
            WHERE upper(btrim("EmployeeCode")) = {normalized} AND "EmployeeId" <> {except}
            """).AnyAsync())
            throw new RequestConflictException("An employee with this code already exists. Restore the archived employee instead of creating a duplicate.");
    }

    private async Task<EmployeeResponse?> Lock(int id, string version)
    {
        // Account first matches password/login lock ordering and lets archive revoke even a just-created session.
        await db.Database.SqlQuery<int>($"""SELECT "Id" AS "Value" FROM "AppAccount" WHERE "EmployeeId" = {id} FOR UPDATE""").ToListAsync();
        await db.Database.SqlQuery<int>($"""SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId" = {id} FOR UPDATE""").ToListAsync();
        var employee = await Find(id);
        if (employee is not null && employee.Version != version)
            throw new RequestConflictException("This employee changed since you opened the page. Refresh employees and try again.");
        return employee;
    }

    private static string? Optional(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    public Task<EmployeeResponse> Create(SaveEmployeeRequest request) => Write(async () =>
    {
        await UniqueCode(request.EmployeeCode);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "Employees" ("EmployeeName", "EmployeeCode", "Email", "PhoneNumber", "Department", "Designation", "Plant", "ReportingManager", "IsDeleted")
            VALUES ({request.EmployeeName}, {request.EmployeeCode}, {request.Email}, {Optional(request.PhoneNumber)},
                    {Optional(request.Department)}, {Optional(request.Designation)}, {Optional(request.Plant)}, {Optional(request.ReportingManager)}, 'N')
            """);
        var created=await Read().SingleAsync(x => x.EmployeeCode == request.EmployeeCode);
        await facilities.SavePrimary(db,created.EmployeeId,request);
        return (await Find(created.EmployeeId))!;
    });

    public Task<EmployeeResponse?> Update(int id, UpdateEmployeeRequest request) => Write<EmployeeResponse?>(async () =>
    {
        var employee = await Lock(id, request.Version);
        if (employee is null) return null;
        if (!employee.IsActive) throw new RequestConflictException("Restore this employee before editing their details.");
        await UniqueCode(request.EmployeeCode, id);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "Employees" SET "EmployeeName" = {request.EmployeeName}, "EmployeeCode" = {request.EmployeeCode},
                "Email" = {request.Email}, "PhoneNumber" = {Optional(request.PhoneNumber)}, "Department" = {Optional(request.Department)},
                "Designation" = {Optional(request.Designation)}, "Plant" = {Optional(request.Plant)}, "ReportingManager" = {Optional(request.ReportingManager)}
            WHERE "EmployeeId" = {id}
            """);
        await facilities.SavePrimary(db,id,request);
        return await Find(id);
    });

    public Task<EmployeeResponse?> ChangeStatus(int id, ChangeEmployeeStatusRequest request, bool active) => Write<EmployeeResponse?>(async () =>
    {
        var employee = await Lock(id, request.Version);
        if (employee is null) return null;
        if (employee.IsOwner) throw new RequestConflictException("The workspace owner's employee record cannot be archived.");
        if (employee.IsActive == active) throw new RequestConflictException(active ? "This employee is already active. Refresh the list." : "This employee is already archived. Refresh the list.");
        if (active) await UniqueCode(employee.EmployeeCode, id);
        // Restoring never silently revives a formerly enabled login, even for legacy archived records.
        await db.Accounts.Where(x => x.EmployeeId == id).ExecuteUpdateAsync(x => x.SetProperty(a => a.Enabled, false));
        await db.Sessions.Where(x => db.Accounts.Any(a => a.Id == x.AccountId && a.EmployeeId == id)).ExecuteDeleteAsync();
        var deleted = active ? 'N' : 'Y';
        await db.Database.ExecuteSqlInterpolatedAsync($"""UPDATE "Employees" SET "IsDeleted" = {deleted} WHERE "EmployeeId" = {id}""");
        return await Find(id);
    });
}
