using System.Security.Claims;
using CorporateSafetyMeeting.API.Common;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Auth;

public sealed class SessionEvents(AuthDbContext db) : CookieAuthenticationEvents
{
    public override async Task ValidatePrincipal(CookieValidatePrincipalContext context)
    {
        if (!Guid.TryParse(context.Principal?.FindFirstValue("session"), out var sessionId))
        {
            context.RejectPrincipal();
            return;
        }
        var account = await (from session in db.Sessions.AsNoTracking()
                             join user in db.Accounts.AsNoTracking() on session.AccountId equals user.Id
                             where session.Id == sessionId && session.ExpiresAt > DateTime.UtcNow && user.Enabled
                             select user).SingleOrDefaultAsync();
        var employee = account is null ? null : await Employee(db, account.EmployeeId);
        if (employee is null)
        {
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync();
            return;
        }
        // All authorization/audit claims are refreshed from the database on every request.
        context.ReplacePrincipal(Principal(account!, employee, sessionId));
    }

    public static Task<AuthEmployee?> Employee(AuthDbContext db, int id) => db.Database.SqlQuery<AuthEmployee>($"""
        SELECT "EmployeeId", "EmployeeName", "EmployeeCode" FROM "Employees"
        WHERE "EmployeeId" = {id} AND "IsDeleted" = 'N'
        """).SingleOrDefaultAsync();

    public static ClaimsPrincipal Principal(AppAccount account, AuthEmployee employee, Guid sessionId) => new(
        new ClaimsIdentity([
            new Claim(ClaimTypes.NameIdentifier, account.Id.ToString()),
            new Claim(ClaimTypes.Name, account.Username),
            new Claim(ClaimTypes.Role, account.Role),
            new Claim("password_change_required", account.MustChangePassword ? "true" : "false"),
            new Claim("employee_id", employee.EmployeeId.ToString()),
            new Claim("employee_name", employee.EmployeeName),
            new Claim("employee_code", employee.EmployeeCode),
            new Claim("session", sessionId.ToString())
        ], CookieAuthenticationDefaults.AuthenticationScheme));

    public override Task RedirectToLogin(RedirectContext<CookieAuthenticationOptions> context) => Error(context, 401, "Sign in to continue.");
    public override Task RedirectToAccessDenied(RedirectContext<CookieAuthenticationOptions> context) => Error(context, 403, context.HttpContext.User.HasClaim("password_change_required", "true") ? "Change your temporary password before opening the workspace." : "You do not have permission to perform this action.");
    private static Task Error(RedirectContext<CookieAuthenticationOptions> context, int status, string message)
    {
        context.Response.StatusCode = status;
        return context.Response.WriteAsJsonAsync(new ApiResponse<object> { Success = false, Message = message });
    }
}
