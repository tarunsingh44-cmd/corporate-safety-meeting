using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class FacilityChatAccess(FacilityDbContext db)
{
 public async Task<ChatAccessSnapshot> Load()
 {
  // Hub calls and background activity must not combine roles and grants from different commits.
  // REST reads/writes already have a transaction; retain that caller's snapshot and locks.
  await using var owned = db.Database.CurrentTransaction is null
   ? await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead) : null;
  var people=await db.Database.SqlQuery<ChatPerson>($"""
   SELECT e."EmployeeId",e."EmployeeName",e."EmployeeCode",a."Id" AS "AccountId"
   FROM "Employees" e JOIN "AppAccount" a ON a."EmployeeId"=e."EmployeeId"
   WHERE e."IsDeleted"='N' AND a."Enabled" AND NOT a."MustChangePassword"
   """).ToListAsync();
  var snapshot = new ChatAccessSnapshot(await db.Facilities.AsNoTracking().ToListAsync(),await db.Assignments.AsNoTracking().Where(x=>x.Active).ToListAsync(),
   await db.Roles.AsNoTracking().Where(x=>x.Active).ToListAsync(),await db.Grants.AsNoTracking().Where(x=>x.Active).ToListAsync(),
   await db.Channels.AsNoTracking().ToListAsync(),await db.Restrictions.AsNoTracking().Where(x=>x.Active).ToListAsync(),people,
   await db.GroupMembers.AsNoTracking().Where(x=>x.Active).ToListAsync());
  if(owned is not null)await owned.CommitAsync();
  return snapshot;
 }
 public async Task<int?> SessionEmployee(Guid session)=>await db.Database.SqlQuery<int>($"""
  SELECT a."EmployeeId" AS "Value" FROM "AppSession" s JOIN "AppAccount" a ON a."Id"=s."AccountId"
  JOIN "Employees" e ON e."EmployeeId"=a."EmployeeId"
  WHERE s."Id"={session} AND s."ExpiresAt">now() AND a."Enabled" AND NOT a."MustChangePassword" AND e."IsDeleted"='N'
  """).Select(x=>(int?)x).SingleOrDefaultAsync();
}
public sealed class ChatPerson { public int EmployeeId {get;set;}public string EmployeeName {get;set;}="";public string EmployeeCode {get;set;}="";public int AccountId {get;set;} }
public sealed record ChatRights(HashSet<string> Permissions,int Rank,string? Restriction)
{
 public bool Can(string action)=>Permissions.Contains("read")&&Permissions.Contains(action);
}
public sealed class ChatAccessSnapshot(List<Facility> facilities,List<EmployeeFacilityAssignment> assignments,List<FacilityChatRole> roles,
 List<FacilityChatGrant> grants,List<FacilityChatChannel> channels,List<FacilityChatRestriction> restrictions,List<ChatPerson> people,List<FacilityChatGroupMember> groupMembers)
{
 public List<Facility> Facilities=>facilities;public List<FacilityChatChannel> Channels=>channels;public List<ChatPerson> People=>people;
 public string Path(long id)=>FacilityService.Path(facilities,id);
 public string Name(int id)=>people.FirstOrDefault(p=>p.EmployeeId==id)?.EmployeeName??"Former employee";
 private bool Under(long child,long parent)=>FacilityService.Ancestors(facilities,child).Any(f=>f.Id==parent);
 public FacilityChatGroupMember? GroupMember(int employee,long channel)=>groupMembers.SingleOrDefault(m=>m.ChannelId==channel&&m.EmployeeId==employee);
 public ChatRights Rights(int employee,FacilityChatChannel channel,bool includeArchivedGroup=false)
 {
  var permissions=new HashSet<string>();var rank=0;var now=DateTime.UtcNow;
  if(!people.Any(p=>p.EmployeeId==employee)||(!channel.Active&&!(includeArchivedGroup&&channel.Kind=="Group"))||!FacilityService.ActivePath(facilities,channel.FacilityId))return new(permissions,rank,"Unavailable");
  if(channel.Kind=="Group"){
   var member=GroupMember(employee,channel.Id);if(member is null)return new(permissions,rank,"Private group");
   var source=channels.FirstOrDefault(c=>c.Id==channel.SourceChannelId&&c.Kind is "Discussion" or "Announcements");
   if(source is null)return new(permissions,rank,"Unavailable");
   var own=Rights(employee,source);if(!own.Can("directMessage"))return new(permissions,rank,"Private chat no longer permitted");
   permissions.UnionWith(own.Permissions.Where(p=>p is not ("publish" or "mentionAll" or "directMessage")));rank=own.Rank;
   if(member.Role is "Owner" or "Manager") { if(own.Can("send"))permissions.Add("manageGroup"); }
   else permissions.ExceptWith(["moderate","restrict","pin"]);
  }else if(channel.Kind=="Direct"){
   if(channel.DirectEmployeeA!=employee&&channel.DirectEmployeeB!=employee)return new(permissions,rank,"Private conversation");
   var source=channels.FirstOrDefault(c=>c.Id==channel.SourceChannelId&&c.Kind is "Discussion" or "Announcements");if(source is null)return new(permissions,rank,"Unavailable");
   var own=Rights(employee,source);var other=Rights(channel.DirectEmployeeA==employee?channel.DirectEmployeeB!.Value:channel.DirectEmployeeA!.Value,source);
   if(!own.Can("directMessage")||!other.Can("directMessage"))return new(permissions,rank,"Direct messaging no longer permitted");
   permissions.UnionWith(own.Permissions.Where(p=>p is not ("publish" or "mentionAll" or "restrict" or "moderate")));rank=own.Rank;
  }else{
   if(channel.MemberRoleId.HasValue&&assignments.Any(a=>a.EmployeeId==employee&&FacilityService.ActivePath(facilities,a.FacilityId)&&
      (a.FacilityId==channel.FacilityId||channel.IncludeDescendants&&Under(a.FacilityId,channel.FacilityId)))){
    var role=roles.FirstOrDefault(r=>r.Id==channel.MemberRoleId);if(role is not null){permissions.UnionWith(role.Permissions);rank=Math.Max(rank,role.Rank);}
   }
   foreach(var grant in grants.Where(g=>g.EmployeeId==employee&&(!g.ExpiresAt.HasValue||g.ExpiresAt>now)&&FacilityService.ActivePath(facilities,g.FacilityId)&&
      (g.FacilityId==channel.FacilityId||g.IncludeDescendants&&Under(channel.FacilityId,g.FacilityId)))){
    var role=roles.FirstOrDefault(r=>r.Id==grant.RoleId);if(role is not null){permissions.UnionWith(role.Permissions);rank=Math.Max(rank,role.Rank);}
   }
  }
  var applicable=restrictions.Where(r=>r.EmployeeId==employee&&(!r.ExpiresAt.HasValue||r.ExpiresAt>now)&&
   (r.ChannelId==channel.Id||r.FacilityId.HasValue&&Under(channel.FacilityId,r.FacilityId.Value)||r.ChannelId==null&&r.FacilityId==null)).ToList();
  if(applicable.Any(r=>r.Kind=="Suspended"))return new([],rank,"Chat access suspended");
  if(applicable.Any(r=>r.Kind=="ReadOnly")){permissions.IntersectWith(["read","acknowledge","directMessage"]);return new(permissions,rank,"Read-only restriction");}
  return new(permissions,rank,null);
 }
 public FacilityChatChannel Require(int employee,long channelId,string permission="read")
 {
  var channel=channels.SingleOrDefault(c=>c.Id==channelId)??throw new MeetingAccessException(404);var rights=Rights(employee,channel);
  if(!rights.Can("read"))throw new MeetingAccessException(404);
  if(!rights.Can(permission))throw new MeetingAccessException(403,rights.Restriction??"Your chat role does not allow this action.");return channel;
 }
 public List<ChatPerson> Members(FacilityChatChannel channel)=>people.Where(p=>Rights(p.EmployeeId,channel).Can("read")).OrderBy(p=>p.EmployeeName).ToList();
}
