using System.Security.Claims;
using CorporateSafetyMeeting.API.Data;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Auth;
public sealed class GuestIdentityStore(ApplicationDbContext db)
{
 public async Task<GuestIdentity?> Find(Guid session) => await db.Database.SqlQuery<GuestIdentity>($"""
   SELECT g."Id" AS "GuestId",g."MeetingOccurrenceId",g."Name",LEAST(g."ExpiresAt",s."ExpiresAt") AS "ExpiresAt"
   FROM "GuestSession" s JOIN "GuestInvitation" g ON g."Id"=s."GuestId"
   WHERE s."Id"={session} AND s."Version"=g."Version" AND g."RevokedOn" IS NULL AND g."ExpiresAt">now() AND s."ExpiresAt">now()
   """).SingleOrDefaultAsync();
 public static ClaimsPrincipal Principal(GuestIdentity guest, Guid session) => new(new ClaimsIdentity([
   new Claim(ClaimTypes.NameIdentifier, "guest:"+guest.GuestId),new Claim(ClaimTypes.Name,guest.Name),new Claim(ClaimTypes.Role,"Guest"),
   new Claim("guest_id",guest.GuestId.ToString()),new Claim("guest_meeting",guest.MeetingOccurrenceId.ToString()),
   new Claim("employee_id","0"),new Claim("password_change_required","false"),new Claim("session",session.ToString())
 ],"Guest"));
}
public sealed class GuestIdentity { public long GuestId { get; set; } public long MeetingOccurrenceId { get; set; } public string Name { get; set; } = ""; public DateTime ExpiresAt { get; set; } }
public sealed class GuestSessionEvents(GuestIdentityStore store) : CookieAuthenticationEvents
{
 public override async Task ValidatePrincipal(CookieValidatePrincipalContext context)
 {
   var guest = Guid.TryParse(context.Principal?.FindFirstValue("session"),out var session) ? await store.Find(session) : null;
   if(guest is null){context.RejectPrincipal();await context.HttpContext.SignOutAsync("Guest");return;}
   context.ReplacePrincipal(GuestIdentityStore.Principal(guest,session));
 }
 public override Task RedirectToLogin(RedirectContext<CookieAuthenticationOptions> c) { c.Response.StatusCode=401;return c.Response.WriteAsJsonAsync(new {success=false,message="Guest access expired. Ask the organizer for a new invitation."}); }
 public override Task RedirectToAccessDenied(RedirectContext<CookieAuthenticationOptions> c) { c.Response.StatusCode=403;return c.Response.WriteAsJsonAsync(new {success=false,message="This invitation only allows access to its meeting room."}); }
}
