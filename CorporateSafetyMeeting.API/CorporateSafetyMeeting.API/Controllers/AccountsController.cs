using Microsoft.AspNetCore.Authorization;
using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Controllers;

// Administrators only. No self-registration or account deletion.
[ApiController, Route("api/accounts"), Authorize(Policy = "Administrator"), TypeFilter(typeof(ApiValidationFilter)), RequestSizeLimit(16_384)]
public sealed class AccountsController(AuthDbContext db, AuthPasswords passwords) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List() => Ok(new ApiResponse<object> { Success = true,
        Data = await db.Database.SqlQuery<AccountResponse>($"""
            SELECT a."Id", a."EmployeeId", e."EmployeeName", e."EmployeeCode", a."Username", a."Role",
                   a."Enabled", a."MustChangePassword", a."CreatedAt", (e."IsDeleted" = 'N') AS "EmployeeActive"
            FROM "AppAccount" a JOIN "Employees" e ON e."EmployeeId" = a."EmployeeId" ORDER BY a."Id"
            """).ToListAsync() });

    [HttpPost]
    public async Task<IActionResult> Create(CreateAccountRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await WriteLocks.Employees(db, exclusive: true);
        if (await SessionEvents.Employee(db, request.EmployeeId) is null)
            throw new RequestValidationException("Select an active employee.");
        var account = new AppAccount { EmployeeId = request.EmployeeId, Username = request.Username.Trim(),
            NormalizedUsername = request.Username.Trim().ToUpperInvariant(), Role = request.Role, MustChangePassword = true };
        if (await db.Accounts.AnyAsync(x => x.EmployeeId == account.EmployeeId || x.NormalizedUsername == account.NormalizedUsername))
            throw new RequestConflictException("This employee or username already has an account.");
        account.PasswordHash = passwords.Hash(account, request.TemporaryPassword);
        db.Accounts.Add(account); await db.SaveChangesAsync(); await transaction.CommitAsync();
        return Ok(new ApiResponse<object> { Success = true, Message = "Account created. Share the temporary password privately; a new password is required at sign-in." });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, UpdateAccountRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var account = await Lock(id);
        if (account is null) return Missing();
        if (request.Enabled == true && await SessionEvents.Employee(db, account.EmployeeId) is null)
            throw new RequestValidationException("This employee is inactive. Reactivate the employee before enabling access.");
        account.Role = request.Role; account.Enabled = request.Enabled!.Value;
        await db.Sessions.Where(x => x.AccountId == id).ExecuteDeleteAsync();
        await db.SaveChangesAsync(); await transaction.CommitAsync();
        return Ok(new ApiResponse<object> { Success = true, Message = "Account access updated. Existing sessions have been revoked." });
    }

    [HttpPost("{id:int}/reset-password")]
    public async Task<IActionResult> Reset(int id, ResetAccountRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var account = await Lock(id);
        if (account is null) return Missing();
        account.PasswordHash = passwords.Hash(account, request.TemporaryPassword);
        account.MustChangePassword = true; account.FailedAttempts = 0; account.LockedUntil = null;
        await db.Sessions.Where(x => x.AccountId == id).ExecuteDeleteAsync();
        await db.SaveChangesAsync(); await transaction.CommitAsync();
        return Ok(new ApiResponse<object> { Success = true, Message = "Password reset and sessions revoked. Share the temporary password privately." });
    }

    private async Task<AppAccount?> Lock(int id)
    {
        await WriteLocks.Employees(db, exclusive: true);
        if (id == 1) throw new RequestConflictException("The owner account is protected. Use Account to change your own password.");
        return (await db.Accounts.FromSqlInterpolated($"""SELECT * FROM "AppAccount" WHERE "Id" = {id} FOR UPDATE""").ToListAsync()).SingleOrDefault();
    }
    private NotFoundObjectResult Missing() => NotFound(new ApiResponse<object> { Success = false, Message = "Account not found." });
}

public sealed class CreateAccountRequest : ResetAccountRequest
{
    [Range(1, int.MaxValue)] public int EmployeeId { get; set; }
    [Required, RegularExpression("[a-zA-Z0-9._-]{3,64}")] public string Username { get; set; } = "";
    [Required, RegularExpression("Employee|Organizer")] public string Role { get; set; } = "Employee";
}
public class ResetAccountRequest
{
    [Required, StringLength(128, MinimumLength = 12)] public string TemporaryPassword { get; set; } = "";
}
public sealed class UpdateAccountRequest
{
    [Required, RegularExpression("Employee|Organizer")] public string Role { get; set; } = "Employee";
    [Required] public bool? Enabled { get; set; }
}
public sealed class AccountResponse
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = "";
    public string EmployeeCode { get; set; } = "";
    public string Username { get; set; } = "";
    public string Role { get; set; } = "";
    public bool Enabled { get; set; }
    public bool EmployeeActive { get; set; }
    public bool MustChangePassword { get; set; }
    public DateTime CreatedAt { get; set; }
}
