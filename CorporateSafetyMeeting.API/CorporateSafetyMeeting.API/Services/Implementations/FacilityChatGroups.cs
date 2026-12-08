using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed partial class FacilityChatService
{
 private static string GroupName(string name) {
  name=name.Trim();if(name.Length<1||name.Length>120||name.Any(char.IsControl))throw new RequestValidationException("Enter a group name on one line, up to 120 characters.");return name;
 }
 private static FacilityChatChannel GroupSource(ChatAccessSnapshot s,int employee,long id) {
  var source=s.Require(employee,id,"directMessage");
  if(source.Kind is not ("Discussion" or "Announcements"))throw new RequestValidationException("Choose a facility conversation as the group's source.");
  s.Require(employee,id,"send");return source;
 }
 private static FacilityChatChannel GroupAccess(ChatAccessSnapshot s,int employee,long id) {
  var group=s.Channels.SingleOrDefault(c=>c.Id==id&&c.Kind=="Group")??throw new MeetingAccessException(404);
  if(!s.Rights(employee,group,true).Can("read"))throw new MeetingAccessException(404);return group;
 }
 private static void GroupManager(ChatAccessSnapshot s,int employee,FacilityChatChannel group,bool ownerOnly=false) {
  if(!s.Rights(employee,group,true).Can("manageGroup")||(ownerOnly&&s.GroupMember(employee,group.Id)?.Role!="Owner"))
   throw new MeetingAccessException(403,ownerOnly?"Only the group owner can do this.":"Your current group role cannot manage membership.");
 }
 private static void EligibleMember(ChatAccessSnapshot s,FacilityChatChannel source,int employee) {
  if(!s.Rights(employee,source).Can("directMessage"))throw new RequestValidationException("Choose an active colleague with private-chat permission in the source conversation.");
 }
 public async Task<object> Groups() {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();var s=await policy.Load();
  var result=s.Channels.Where(c=>c.Kind=="Group"&&s.Rights(Employee,c,true).Can("read"))
   .OrderBy(c=>c.Name).Select(c=>new{c.Id,c.Name,c.Active,c.Version,Role=s.GroupMember(Employee,c.Id)!.Role,SourceName=s.Channels.First(x=>x.Id==c.SourceChannelId).Name}).ToList();
  await tx.CommitAsync();return result;
 }
 public async Task<object> GroupCandidates(long sourceId) {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();var s=await policy.Load();var source=GroupSource(s,Employee,sourceId);
  var people=s.Members(source).Where(p=>s.Rights(p.EmployeeId,source).Can("directMessage")).ToList();
  var result=new{SourceId=source.Id,SourceName=source.Name,Count=people.Count,People=people.Take(500).Select(p=>new{p.EmployeeId,p.EmployeeName,p.EmployeeCode})};
  await tx.CommitAsync();return result;
 }
 public async Task<object> Group(long id) {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();var s=await policy.Load();var c=GroupAccess(s,Employee,id);
  var members=await db.GroupMembers.AsNoTracking().Where(m=>m.ChannelId==id&&m.Active).OrderBy(m=>m.JoinedOn).ToListAsync();
  var ids=members.Select(m=>m.EmployeeId).ToArray();var names=await db.Database.SqlQuery<ChatAuthor>($"""SELECT "EmployeeId","EmployeeName" FROM "Employees" WHERE "EmployeeId"=ANY({ids})""").ToDictionaryAsync(p=>p.EmployeeId,p=>p.EmployeeName);
  var result=new{c.Id,c.Name,c.Active,c.Version,c.SourceChannelId,SourceName=s.Channels.Single(x=>x.Id==c.SourceChannelId).Name,
   Role=s.GroupMember(Employee,id)!.Role,CanManage=s.Rights(Employee,c,true).Can("manageGroup"),
   Members=members.Select(m=>new{m.EmployeeId,EmployeeName=names.GetValueOrDefault(m.EmployeeId,"Former employee"),m.Role,m.JoinedOn,Available=s.Rights(m.EmployeeId,c,true).Can("read")})};
  await tx.CommitAsync();return result;
 }
 public Task<FacilityChatChannel> CreateGroup(ChatGroupCreateRequest r)=>Write(async()=>{
  var s=await policy.Load();var source=GroupSource(s,Employee,r.SourceChannelId);var name=GroupName(r.Name);
  if(!r.ShareHistoryConfirmed)throw new RequestValidationException("Confirm that selected people can read group messages and shared files.");
  if(r.EmployeeIds.Length<1||r.EmployeeIds.Length>49||r.EmployeeIds.Distinct().Count()!=r.EmployeeIds.Length||r.EmployeeIds.Contains(Employee))throw new RequestValidationException("Choose 1–49 different colleagues; you are included as owner.");
  foreach(var id in r.EmployeeIds)EligibleMember(s,source,id);
  if(s.Channels.Count(c=>c.Kind=="Group"&&c.Active&&s.GroupMember(Employee,c.Id)?.Role=="Owner")>=20)throw new RequestConflictException("You already own 20 active groups. Archive an unused group first.");
  var group=new FacilityChatChannel{Name=name,Kind="Group",FacilityId=source.FacilityId,SourceChannelId=source.Id};db.Channels.Add(group);await db.SaveChangesAsync();
  var now=DateTime.UtcNow;foreach(var id in r.EmployeeIds.Append(Employee))db.GroupMembers.Add(new(){ChannelId=group.Id,EmployeeId=id,Role=id==Employee?"Owner":"Member",JoinedOn=now,UpdatedOn=now});
  Changed(group.Id);await facilities.Audit("ChatGroupCreated","ChatGroup",group.Id,new{group.Name,group.SourceChannelId,Members=r.EmployeeIds,Owner=Employee});return group;
 },true);
 public Task<bool> ChangeGroup(long id,ChatGroupChangeRequest r)=>Write(async()=>{
  var s=await policy.Load();var view=GroupAccess(s,Employee,id);FacilityService.Version(view.Version,r.Version);
  var group=await db.Channels.SingleAsync(c=>c.Id==id);var member=s.GroupMember(Employee,id)!;
  var target=r.EmployeeId.HasValue?await db.GroupMembers.SingleOrDefaultAsync(m=>m.ChannelId==id&&m.EmployeeId==r.EmployeeId):null;
  var now=DateTime.UtcNow;var before=new{group.Name,group.Active,TargetRole=target?.Role,TargetActive=target?.Active};
  if(r.Action=="leave") {
   if(member.Role=="Owner")throw new RequestConflictException("Transfer ownership before leaving, or archive the group.");
   target=await db.GroupMembers.SingleAsync(m=>m.ChannelId==id&&m.EmployeeId==Employee);target.Active=false;target.UpdatedOn=now;
  }else {
   GroupManager(s,Employee,view,r.Action is "role" or "transfer" or "archive" or "restore");
   if(!group.Active&&r.Action!="restore")throw new RequestConflictException("Restore this archived group before changing it.");
   switch(r.Action) {
    case "rename": group.Name=GroupName(r.Name??"");break;
    case "add": {
     if(!r.EmployeeId.HasValue||!r.ShareHistoryConfirmed)throw new RequestValidationException("Choose a colleague and confirm access to earlier group messages and files.");
     EligibleMember(s,s.Channels.Single(c=>c.Id==group.SourceChannelId),r.EmployeeId.Value);
     if(target?.Active==true)throw new RequestConflictException("This colleague is already a group member.");
     if(await db.GroupMembers.CountAsync(m=>m.ChannelId==id&&m.Active)>=50)throw new RequestConflictException("A group can have up to 50 members.");
     if(target is null){target=new(){ChannelId=id,EmployeeId=r.EmployeeId.Value};db.GroupMembers.Add(target);}
     target.Role="Member";target.Active=true;target.JoinedOn=now;target.UpdatedOn=now;break;
    }
    case "remove":
     if(target is null||!target.Active)throw new RequestValidationException("Choose a current group member.");
     if(target.EmployeeId==Employee||target.Role=="Owner"||member.Role!="Owner"&&target.Role!="Member")throw new MeetingAccessException(403,"Managers may remove ordinary members. Use Leave group to leave yourself.");
     target.Active=false;target.UpdatedOn=now;break;
    case "role":
     if(target is null||!target.Active||target.Role=="Owner"||r.Role is not ("Manager" or "Member"))throw new RequestValidationException("Choose a current member and the Manager or Member role.");
     if(r.Role=="Manager")EligibleMember(s,s.Channels.Single(c=>c.Id==group.SourceChannelId),target.EmployeeId);
     target.Role=r.Role;target.UpdatedOn=now;break;
    case "transfer": {
     if(target is null||!target.Active||target.EmployeeId==Employee)throw new RequestValidationException("Choose another current member as owner.");
     if(!s.Rights(target.EmployeeId,view,true).Can("send"))throw new RequestValidationException("The new owner must currently be allowed to send messages in this group.");
     if(s.Channels.Count(c=>c.Kind=="Group"&&c.Active&&s.GroupMember(target.EmployeeId,c.Id)?.Role=="Owner")>=20)throw new RequestConflictException("The selected colleague already owns 20 active groups.");
     var owner=await db.GroupMembers.SingleAsync(m=>m.ChannelId==id&&m.Active&&m.Role=="Owner");owner.Role="Manager";owner.UpdatedOn=now;
     // Release the unique owner index before assigning its successor, within the same locked transaction.
     await db.SaveChangesAsync();target.Role="Owner";target.UpdatedOn=now;break;
    }
    case "archive": group.Active=false;break;
    case "restore":
     if(!group.Active&&s.Channels.Count(c=>c.Kind=="Group"&&c.Active&&s.GroupMember(Employee,c.Id)?.Role=="Owner")>=20)throw new RequestConflictException("Archive another group before restoring this one; the limit is 20 active groups per owner.");
     group.Active=true;break;
    default: throw new RequestValidationException("Choose a supported group action.");
   }
  }
  group.Version++;Changed(id);await facilities.Audit("ChatGroupChanged","ChatGroup",id,new{r.Action,Actor=Employee,Target=target?.EmployeeId,Before=before,After=new{group.Name,group.Active,TargetRole=target?.Role,TargetActive=target?.Active}});return true;
 },true);
}
public sealed class ChatGroupCreateRequest {
 [Range(1,long.MaxValue)]public long SourceChannelId {get;set;}
 [Required,StringLength(120)]public string Name {get;set;}="";
 [Required,MinLength(1),MaxLength(49)]public int[] EmployeeIds {get;set;}=[];
 public bool ShareHistoryConfirmed {get;set;}
}
public sealed class ChatGroupChangeRequest:FacilityVersionRequest {
 [Required]public string Action {get;set;}="";
 public int? EmployeeId {get;set;} public string? Name {get;set;} public string? Role {get;set;} public bool ShareHistoryConfirmed {get;set;}
}
