using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Controllers;

[ApiController, Route("api/auth"), RequestSizeLimit(16_384)]
public sealed class AuthController(AuthDbContext db, AuthPasswords passwords, SetupKey setupKey, IAntiforgery antiforgery, SignInThrottle throttle) : ControllerBase
{
    [AllowAnonymous, HttpGet("session")]
    public async Task<IActionResult> Session()
    {
        var setupRequired = !await db.Accounts.AnyAsync();
        return Ok(new ApiResponse<object> { Success = true, Data = new {
            setupRequired, setupAvailable = setupRequired && setupKey.Available,
            user = User.Identity?.IsAuthenticated == true ? Profile() : null,
            csrfToken = antiforgery.GetAndStoreTokens(HttpContext).RequestToken
        }});
    }

    [AllowAnonymous, HttpPost("setup"), EnableRateLimiting("credentials")]
    public async Task<IActionResult> Setup(SetupRequest request)
    {
        if (!setupKey.Matches(request.SetupKey)) return Failure(403, "The setup key is invalid or setup is unavailable.");
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(78361042)");
        if (await db.Accounts.AnyAsync()) return Failure(409, "Administrator setup has already been completed.");

        AuthEmployee? employee;
        if (!string.IsNullOrWhiteSpace(request.EmployeeCode))
        {
            var code = request.EmployeeCode.Trim();
            employee = await db.Database.SqlQuery<AuthEmployee>($"""
                SELECT "EmployeeId", "EmployeeName", "EmployeeCode" FROM "Employees"
                WHERE "EmployeeCode" = {code} AND "IsDeleted" = 'N'
                """).SingleOrDefaultAsync();
            if (employee is null) return Failure(400, "No active employee has that employee code.");
        }
        else
        {
            var code = "APP-" + Guid.NewGuid().ToString("N")[..12];
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "Employees" ("EmployeeName", "EmployeeCode", "Email", "IsDeleted")
                VALUES ({request.DisplayName.Trim()}, {code}, {request.Email.Trim()}, 'N')
                """);
            employee = await db.Database.SqlQuery<AuthEmployee>($"""
                SELECT "EmployeeId", "EmployeeName", "EmployeeCode" FROM "Employees" WHERE "EmployeeCode" = {code}
                """).SingleAsync();
        }
        var account = new AppAccount {
            Id = 1, Role = "Administrator", EmployeeId = employee.EmployeeId, Username = request.Username.Trim(),
            NormalizedUsername = request.Username.Trim().ToUpperInvariant()
        };
        account.PasswordHash = passwords.Hash(account, request.Password);
        db.Accounts.Add(account);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        setupKey.Complete();
        // Setup does not create a session: the owner verifies the new credentials on the sign-in screen.
        return Ok(new ApiResponse<object> { Success = true, Message = "Administrator created. Sign in with your new account." });
    }

    [AllowAnonymous, HttpPost("login"), EnableRateLimiting("credentials")]
    public async Task<IActionResult> Login(LoginRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var username = request.Username.Trim().ToUpperInvariant();
        var account = (await db.Accounts.FromSqlInterpolated($"""
            SELECT * FROM "AppAccount" WHERE "NormalizedUsername" = {username} FOR UPDATE
            """).ToListAsync()).SingleOrDefault();
        var verified = passwords.Verify(account, request.Password);
        var employee = account is null ? null : await SessionEvents.Employee(db, account.EmployeeId);
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        // A device that guessed wrong 5 times is refused for 15 minutes, even with the right password.
        // Other devices can still sign in, so one person cannot lock a colleague (or the administrator) out.
        if (throttle.IsBlocked(username, ip) || account is null || !account.Enabled || employee is null || account.LockedUntil > DateTime.UtcNow)
        {
            if (verified == PasswordVerificationResult.Failed || account is null) throttle.RecordFailure(username, ip);
            return Failure(401, "Unable to sign in. Check your credentials or try again later.");
        }
        if (verified == PasswordVerificationResult.Failed)
        {
            throttle.RecordFailure(username, ip);
            // Account-wide backstop for guessing spread across many devices.
            account.FailedAttempts++;
            if (account.FailedAttempts >= SignInThrottle.AccountAttempts)
            {
                account.LockedUntil = DateTime.UtcNow.Add(SignInThrottle.BlockPeriod);
                account.FailedAttempts = 0;
            }
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
            return Failure(401, "Unable to sign in. Check your credentials or try again later.");
        }
        throttle.Clear(username, ip);
        account.FailedAttempts = 0; account.LockedUntil = null;
        if (verified == PasswordVerificationResult.SuccessRehashNeeded) account.PasswordHash = passwords.Hash(account, request.Password);
        await db.Sessions.Where(x => x.ExpiresAt <= DateTime.UtcNow).ExecuteDeleteAsync();
        var session = new AppSession { AccountId = account.Id };
        db.Sessions.Add(session);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        var principal = SessionEvents.Principal(account, employee, session.Id);
        await HttpContext.SignInAsync(principal, new AuthenticationProperties { IsPersistent = false, ExpiresUtc = session.ExpiresAt });
        HttpContext.User = principal;
        return Ok(new ApiResponse<object> { Success = true, Data = new {
            user = Profile(), csrfToken = antiforgery.GetAndStoreTokens(HttpContext).RequestToken
        }});
    }

    [Microsoft.AspNetCore.Authorization.Authorize, HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var id = Guid.Parse(User.FindFirstValue("session")!);
        await db.Sessions.Where(x => x.Id == id).ExecuteDeleteAsync();
        await HttpContext.SignOutAsync();
        return Ok(new ApiResponse<object> { Success = true, Message = "Signed out." });
    }

    [Microsoft.AspNetCore.Authorization.Authorize, HttpPost("password"), EnableRateLimiting("credentials")]
    public async Task<IActionResult> Password(ChangePasswordRequest request)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var accountId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var account = (await db.Accounts.FromSqlInterpolated($"""SELECT * FROM "AppAccount" WHERE "Id" = {accountId} FOR UPDATE""").ToListAsync()).Single();
        if (!await db.Sessions.AnyAsync(x => x.Id == Guid.Parse(User.FindFirstValue("session")!) && x.ExpiresAt > DateTime.UtcNow))
            return Failure(401, "Sign in again before changing your password.");
        if (account.LockedUntil > DateTime.UtcNow) return Failure(400, "Unable to change password. Try again later.");
        if (passwords.Verify(account, request.CurrentPassword) == PasswordVerificationResult.Failed)
        {
            account.FailedAttempts++;
            if (account.FailedAttempts >= 5) { account.LockedUntil = DateTime.UtcNow.AddMinutes(15); account.FailedAttempts = 0; }
            await db.SaveChangesAsync(); await transaction.CommitAsync();
            return Failure(400, "The current password is incorrect.");
        }
        if (passwords.Verify(account, request.NewPassword) != PasswordVerificationResult.Failed)
            return Failure(400, "Choose a different password from your current or temporary password.");
        account.PasswordHash = passwords.Hash(account, request.NewPassword);
        account.MustChangePassword = false;
        account.FailedAttempts = 0; account.LockedUntil = null;
        await db.Sessions.Where(x => x.AccountId == account.Id).ExecuteDeleteAsync();
        await db.SaveChangesAsync(); await transaction.CommitAsync();
        await HttpContext.SignOutAsync();
        return Ok(new ApiResponse<object> { Success = true, Message = "Password changed. Sign in again on each device." });
    }

    private object Profile() => new {
        username = User.Identity!.Name, employeeId = int.Parse(User.FindFirstValue("employee_id")!),
        employeeName = User.FindFirstValue("employee_name"), employeeCode = User.FindFirstValue("employee_code"),
        role = User.FindFirstValue(ClaimTypes.Role),
        mustChangePassword = User.HasClaim("password_change_required", "true")
    };
    private ObjectResult Failure(int status, string message) => StatusCode(status, new ApiResponse<object> {
        Success = false, Message = message, Errors = [message]
    });
}

public sealed class LoginRequest
{
    [Required, StringLength(64)] public string Username { get; set; } = "";
    [Required, StringLength(128)] public string Password { get; set; } = "";
}
public sealed class SetupRequest
{
    [Required, StringLength(256)] public string SetupKey { get; set; } = "";
    [Required, RegularExpression("[a-zA-Z0-9._-]{3,64}")] public string Username { get; set; } = "";
    [Required, StringLength(128, MinimumLength = 12)] public string Password { get; set; } = "";
    [Required, StringLength(100)] public string DisplayName { get; set; } = "";
    [Required, EmailAddress, StringLength(150)] public string Email { get; set; } = "";
    [StringLength(50)] public string? EmployeeCode { get; set; }
}
public sealed class ChangePasswordRequest
{
    [Required, StringLength(128)] public string CurrentPassword { get; set; } = "";
    [Required, StringLength(128, MinimumLength = 12)] public string NewPassword { get; set; } = "";
}
