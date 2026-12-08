using System.Security.Claims;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Controllers;
[ApiController,Route("api/MeetingGuests/{id:long}"),Authorize(Policy="Planner"),RequestSizeLimit(8192)]
[ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
public sealed class MeetingGuestsController(MeetingGuestService service):ControllerBase
{
 [HttpGet]public async Task<IActionResult> Page(long id)=>Ok(new ApiResponse<object>{Success=true,Data=await service.Page(id)});
 [HttpPost]public async Task<IActionResult> Create(long id,CreateGuestRequest body)=>Ok(new ApiResponse<object>{Success=true,Data=await service.Create(id,body)});
 [HttpPost("{guestId:long}/link")]public async Task<IActionResult> Rotate(long id,long guestId,GuestVersionRequest body)=>Ok(new ApiResponse<object>{Success=true,Data=await service.Rotate(id,guestId,body)});
 [HttpPost("{guestId:long}/revoke")]public async Task<IActionResult> Revoke(long id,long guestId,GuestVersionRequest body){await service.Revoke(id,guestId,body);return Ok(new ApiResponse<bool>{Success=true,Data=true});}
}
[ApiController,Route("api/guest-access"),RequestSizeLimit(8192)]
[ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
public sealed class GuestAccessController(MeetingGuestService service,GuestIdentityStore guests,ApplicationDbContext db,IAntiforgery antiforgery):ControllerBase
{
 [AllowAnonymous,HttpGet("session")]public async Task<IActionResult> Session()
 {
   var guest=Guid.TryParse(User.FindFirstValue("session"),out var session)?await guests.Find(session):null;
   object? meeting=null;
   if(guest is not null) meeting=await db.MeetingOccurrences.AsNoTracking().Where(m=>m.MeetingOccurrenceId==guest.MeetingOccurrenceId)
      .Select(m=>new{m.MeetingOccurrenceId,m.MeetingCode,Title=m.MeetingSeries!.Title,Status=m.MeetingStatus!.StatusName,m.ScheduledStartDateTime,m.ScheduledEndDateTime}).SingleAsync();
   return Ok(new ApiResponse<object>{Success=true,Data=new{Guest=guest,Meeting=meeting,CsrfToken=antiforgery.GetAndStoreTokens(HttpContext).RequestToken}});
 }
 [AllowAnonymous,HttpPost("redeem"),EnableRateLimiting("credentials")]public async Task<IActionResult> Redeem(GuestRedeemRequest body)
 {
   var result=await service.Redeem(body.Token);var principal=GuestIdentityStore.Principal(result.Guest,result.Session);
   await HttpContext.SignInAsync("Guest",principal,new AuthenticationProperties{IsPersistent=false,ExpiresUtc=result.Guest.ExpiresAt});
   HttpContext.User=principal;return await Session();
 }
 [Authorize(Policy="GuestOnly"),HttpPost("logout")]public async Task<IActionResult> Logout()
 {
   if(Guid.TryParse(User.FindFirstValue("session"),out var session))await db.GuestSessions.Where(s=>s.Id==session).ExecuteUpdateAsync(s=>s.SetProperty(x=>x.ExpiresAt,DateTime.UtcNow));
   await HttpContext.SignOutAsync("Guest");return Ok(new ApiResponse<bool>{Success=true,Data=true});
 }
}
