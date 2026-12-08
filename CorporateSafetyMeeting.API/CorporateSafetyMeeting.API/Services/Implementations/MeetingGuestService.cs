using System.ComponentModel.DataAnnotations;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class MeetingGuestService(ApplicationDbContext db, MeetingAccess access, IDataProtectionProvider protection, MeetingEmailService email)
{
    internal const string Protector = "SafetyMeet.GuestLink.v1";
    public async Task<object> Page(long id)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
        await access.RequireOccurrence(id,"manage");
        var m = await db.MeetingOccurrences.AsNoTracking().Include(x=>x.MeetingSeries).Include(x=>x.MeetingStatus).SingleOrDefaultAsync(x=>x.MeetingOccurrenceId==id) ?? throw new MeetingAccessException(404);
        var guests = await db.GuestInvitations.AsNoTracking().Where(g=>g.MeetingOccurrenceId==id).OrderByDescending(g=>g.Id).ToListAsync();
        var visits = await db.GuestRoomVisits.AsNoTracking().Where(v=>v.MeetingOccurrenceId==id).OrderBy(v=>v.JoinedOn).ToListAsync();
        var result = new { MeetingOccurrenceId=id, MeetingCode=m.MeetingCode, MeetingTitle=m.MeetingSeries!.Title,
            CanInvite=m.MeetingSeries.IsActive=='Y' && m.MeetingStatus!.IsDeleted=='N' && m.MeetingStatus.StatusName is "Scheduled" or "Active",
            Guests=guests.Select(g=>new {g.Id,g.Name,g.Email,g.Version,g.ExpiresAt,g.TokenUsedOn,g.RevokedOn,
                Visits=visits.Where(v=>v.GuestId==g.Id).Select(v=>new {v.JoinedOn,v.LeftOn,v.LastSeenOn,v.CloseReason,
                    Seconds=Math.Max(0,(int)((v.LeftOn??v.LastSeenOn)-v.JoinedOn).TotalSeconds)}).ToList()}).ToList() };
        await tx.CommitAsync(); return result;
    }
    private async Task Lock(long id)
    {
        var m=await MeetingLifecycle.LockAsync(db,id)??throw new MeetingAccessException(404);await access.RequireOccurrence(id,"manage");
        if(m.MeetingStatus!.IsDeleted!='N' || m.MeetingStatus.StatusName is not ("Scheduled" or "Active") || m.MeetingSeries!.IsActive!='Y')
            throw new RequestConflictException("Invite guests only to a Scheduled or Active meeting.");
    }
    public async Task<object> Create(long id, CreateGuestRequest request)
    {
        if(!MailAddress.TryCreate(request.Email,out var address)||address.Address!=request.Email.Trim()||request.Email.Any(char.IsControl))
            throw new RequestValidationException("Enter a single valid guest email address.");
        if(string.IsNullOrWhiteSpace(request.Name)||request.Name.Any(char.IsControl))throw new RequestValidationException("Enter the guest's name on one line.");
        await using var tx=await db.Database.BeginTransactionAsync();await Lock(id);
        var now=DateTime.UtcNow;
        if(await db.GuestInvitations.CountAsync(g=>g.MeetingOccurrenceId==id&&g.RevokedOn==null&&g.ExpiresAt>now)>=100)
            throw new RequestConflictException("This meeting already has 100 current guest invitations.");
        var token=Token();
        var g=new GuestInvitation {MeetingOccurrenceId=id,Name=request.Name.Trim(),Email=request.Email.Trim(),TokenHash=Hash(token),CreatedBy=access.EmployeeId,
            CreatedOn=now,ExpiresAt=now.AddHours(request.AccessHours)};
        db.GuestInvitations.Add(g);await db.SaveChangesAsync();await Queue(g,token);await Audit(g,"GuestInvited");await tx.CommitAsync();
        return new {g.Id,g.Version,g.ExpiresAt,Link=email.AppUrl+"guest#"+token};
    }
    public async Task<object> Rotate(long id,long guestId, GuestVersionRequest request)
    {
        await using var tx=await db.Database.BeginTransactionAsync();await Lock(id);
        var g=await Locked(id,guestId,request.Version);
        if(g.RevokedOn.HasValue)throw new RequestConflictException("This invitation was revoked. Create a new guest invitation.");
        var token=Token();g.TokenHash=Hash(token);g.Version++;g.TokenUsedOn=null;g.ExpiresAt=DateTime.UtcNow.AddHours(request.AccessHours);
        await db.SaveChangesAsync();await Queue(g,token);await Audit(g,"GuestLinkReplaced");await tx.CommitAsync();
        return new {g.Id,g.Version,g.ExpiresAt,Link=email.AppUrl+"guest#"+token};
    }
    public async Task Revoke(long id,long guestId, GuestVersionRequest request)
    {
        await using var tx=await db.Database.BeginTransactionAsync();
        await MeetingLifecycle.LockAsync(db,id);await access.RequireOccurrence(id,"manage");
        var g=await Locked(id,guestId,request.Version);g.RevokedOn=DateTime.UtcNow;g.Version++;
        await db.SaveChangesAsync();await Audit(g,"GuestRevoked");await tx.CommitAsync();
    }
    private async Task<GuestInvitation> Locked(long id,long guestId,int version)
    {
        var g=(await db.GuestInvitations.FromSqlInterpolated($"""SELECT * FROM "GuestInvitation" WHERE "Id"={guestId} AND "MeetingOccurrenceId"={id} FOR UPDATE""").ToListAsync()).SingleOrDefault()??throw new MeetingAccessException(404);
        if(g.Version!=version||g.Version==int.MaxValue)throw new RequestConflictException("Guest access changed. Refresh before continuing.");
        return g;
    }
    private Task<int> Queue(GuestInvitation g,string token)
    {
        var protectedToken=protection.CreateProtector(Protector).Protect(token);
        return db.Database.ExecuteSqlInterpolatedAsync($"""
          INSERT INTO "MeetingEmailDelivery" ("MeetingOccurrenceId","GuestInvitationId","GuestVersion","ProtectedToken")
          VALUES ({g.MeetingOccurrenceId},{g.Id},{g.Version},{protectedToken})
          """);
    }
    private Task<int> Audit(GuestInvitation g,string action)
    {
        var data=JsonSerializer.Serialize(new {g.Id,g.Version,g.ExpiresAt,g.RevokedOn});
        return db.Database.ExecuteSqlInterpolatedAsync($"""
          INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId","EntityName","EntityId","ActionType","NewValue","ChangedBy","ChangedOn")
          VALUES ({g.MeetingOccurrenceId},'GuestInvitation',{g.Id},{action},CAST({data} AS jsonb),{access.EmployeeId},timezone('UTC',now()))
          """);
    }
    public async Task<(GuestIdentity Guest,Guid Session)> Redeem(string token)
    {
        if(token.Length!=64||!token.All(Uri.IsHexDigit))throw new RequestValidationException("This guest link is invalid or expired. Ask the organizer for a new link.");
        await using var tx=await db.Database.BeginTransactionAsync();var hash=Hash(token);
        var g=(await db.GuestInvitations.FromSqlInterpolated($"""SELECT * FROM "GuestInvitation" WHERE "TokenHash"={hash} FOR UPDATE""").ToListAsync()).SingleOrDefault();
        var now=DateTime.UtcNow;
        if(g is null||g.RevokedOn.HasValue||g.TokenUsedOn.HasValue||g.ExpiresAt<=now)
            throw new RequestValidationException("This guest link is invalid, already used or expired. Ask the organizer for a new link.");
        var meeting=await db.MeetingOccurrences.AsNoTracking().Include(m=>m.MeetingStatus).Include(m=>m.MeetingSeries).SingleAsync(m=>m.MeetingOccurrenceId==g.MeetingOccurrenceId);
        if(meeting.MeetingSeries!.IsActive!='Y' || meeting.MeetingStatus!.IsDeleted!='N' || meeting.MeetingStatus.StatusName is not ("Scheduled" or "Active"))throw new RequestConflictException("This meeting is no longer accepting guests.");
        var expires=g.ExpiresAt<now.AddHours(8)?g.ExpiresAt:now.AddHours(8);var session=new GuestSession{Id=Guid.NewGuid(),GuestId=g.Id,Version=g.Version,ExpiresAt=expires};
        g.TokenUsedOn=now;db.GuestSessions.Add(session);await db.SaveChangesAsync();await tx.CommitAsync();
        return (new GuestIdentity{GuestId=g.Id,MeetingOccurrenceId=g.MeetingOccurrenceId,Name=g.Name,ExpiresAt=expires},session.Id);
    }
    private static string Token()=>Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    private static string Hash(string token)=>Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
public sealed class CreateGuestRequest
{
 [Required,StringLength(200)]public string Name{get;set;}="";
 [Required,StringLength(320),EmailAddress]public string Email{get;set;}="";
 [Range(1,168)]public int AccessHours{get;set;}=72;
}
public sealed class GuestVersionRequest
{
 [Range(1,int.MaxValue)]public int Version{get;set;}
 [Range(1,168)]public int AccessHours{get;set;}=72;
}
public sealed class GuestRedeemRequest { [Required,StringLength(64,MinimumLength=64)]public string Token{get;set;}=""; }
