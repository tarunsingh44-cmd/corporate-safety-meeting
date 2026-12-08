using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed partial class FacilityChatService(FacilityDbContext db,FacilityChatAccess policy,FacilityService facilities,MeetingAccess actor,IHttpContextAccessor http,IConfiguration configuration,IWebHostEnvironment environment,IDataProtectionProvider protection)
{
 internal int Employee=>actor.EmployeeId;
 private int EditMinutes=>Math.Clamp(configuration.GetValue("FacilityChat:EditMinutes",15),0,1440);
 private async Task CurrentSession(){
  if(!Guid.TryParse(http.HttpContext?.User.FindFirstValue("session"),out var session)||await policy.SessionEmployee(session)!=Employee)throw new MeetingAccessException(403,"Your chat session expired. Sign in again.");
 }
 private async Task<T> Write<T>(Func<Task<T>> action,bool policyChange=false){
  await using var tx=await db.Database.BeginTransactionAsync();await WriteLocks.SharedAsync(db);await WriteLocks.Chat(db);await CurrentSession();
  var result=await action();await db.SaveChangesAsync();
  if(policyChange){var state=await db.State.SingleAsync();state.Version++;await db.SaveChangesAsync();}
  await tx.CommitAsync();return result;
 }
 private void Changed(long channel){db.Events.Add(new(){ChannelId=channel,CreatedOn=DateTime.UtcNow});}
 private static string Body(string value){value=value.Trim();if(value.Length>4000||value.Any(c=>char.IsControl(c)&&c!='\n'&&c!='\r'&&c!='\t'))throw new RequestValidationException("Messages allow up to 4,000 characters.");return value;}
 private static string Reason(string value){value=value.Trim();if(value.Length<3||value.Length>500)throw new RequestValidationException("Enter a reason between 3 and 500 characters.");return value;}
 public async Task<object> Channels(){
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();var s=await policy.Load();
  var states=await db.Reads.AsNoTracking().Where(x=>x.EmployeeId==Employee).ToDictionaryAsync(x=>x.ChannelId);
  var allowed=s.Channels.Where(c=>s.Rights(Employee,c).Can("read")).ToList();var rows=new List<object>();
  foreach(var c in allowed){var last=states.GetValueOrDefault(c.Id)?.LastMessageId??0;
   rows.Add(new{c.Id,c.Name,c.Kind,c.FacilityId,FacilityPath=s.Path(c.FacilityId),Permissions=s.Rights(Employee,c).Permissions.Order().ToArray(),Restriction=s.Rights(Employee,c).Restriction,
    Unread=await db.Messages.CountAsync(m=>m.ChannelId==c.Id&&m.Id>last&&m.SenderId!=Employee&&!m.Deleted),c.DirectEmployeeA,c.DirectEmployeeB});
  }
  var result=new{EmployeeId=Employee,Channels=rows,EditMinutes};await tx.CommitAsync();return result;
 }
 public async Task<object> Messages(long channelId,long? before,string? query,long? thread){
  if(before<=0||thread<=0||query?.Length>100)throw new RequestValidationException("Invalid message filter.");
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();var s=await policy.Load();var channel=s.Require(Employee,channelId);var rights=s.Rights(Employee,channel);
  var q=db.Messages.AsNoTracking().Where(m=>m.ChannelId==channelId);
  if(before.HasValue)q=q.Where(m=>m.Id<before);if(!string.IsNullOrWhiteSpace(query)){var term=query.Trim().ToLowerInvariant();q=q.Where(m=>!m.Deleted&&m.Body.ToLower().Contains(term));}
  if(thread.HasValue){if(!await db.Messages.AnyAsync(m=>m.Id==thread&&m.ChannelId==channelId))throw new MeetingAccessException(404);q=q.Where(m=>m.Id==thread||m.ReplyToId==thread);}
  var messages=await q.OrderByDescending(m=>m.Id).Take(51).ToListAsync();var more=messages.Count>50;messages=messages.Take(50).OrderBy(m=>m.Id).ToList();
  var pins=await db.Messages.AsNoTracking().Where(m=>m.ChannelId==channelId&&m.Pinned&&!m.Deleted).OrderByDescending(m=>m.Id).Take(10).ToListAsync();
  var result=new{Channel=new{channel.Id,channel.Name,channel.Kind,channel.FacilityId,FacilityPath=s.Path(channel.FacilityId)},Permissions=rights.Permissions.Order().ToArray(),rights.Restriction,
   Messages=await Views(messages,s,channel),Pins=await Views(pins,s,channel),HasMore=more,NextBefore=more?messages.FirstOrDefault()?.Id:null,
   Members=s.Members(channel).Select(p=>new{p.EmployeeId,p.EmployeeName,p.EmployeeCode}).Take(500).ToList(),MemberCount=s.Members(channel).Count};
  await tx.CommitAsync();return result;
 }
 private async Task<List<object>> Views(List<FacilityChatMessage> messages,ChatAccessSnapshot s,FacilityChatChannel channel){
  var ids=messages.Select(x=>x.Id).ToArray();var attachments=await db.Attachments.AsNoTracking().Where(a=>a.MessageId.HasValue&&ids.Contains(a.MessageId.Value)).ToListAsync();
  var reactions=await db.Reactions.AsNoTracking().Where(r=>ids.Contains(r.MessageId)).ToListAsync();var notices=await db.Notices.AsNoTracking().Where(n=>ids.Contains(n.MessageId)).ToListAsync();
  var parentIds=messages.Where(m=>m.ReplyToId.HasValue).Select(m=>m.ReplyToId!.Value).ToArray();var parents=await db.Messages.AsNoTracking().Where(m=>parentIds.Contains(m.Id)&&m.ChannelId==channel.Id).ToDictionaryAsync(m=>m.Id);
  var senderIds=messages.Select(m=>m.SenderId).Concat(parents.Values.Select(m=>m.SenderId)).Distinct().ToArray();
  var names=await db.Database.SqlQuery<ChatAuthor>($"""SELECT "EmployeeId","EmployeeName" FROM "Employees" WHERE "EmployeeId"=ANY({senderIds})""").ToDictionaryAsync(p=>p.EmployeeId,p=>p.EmployeeName);
  var rights=s.Rights(Employee,channel);var rows=new List<object>();
  foreach(var m in messages){var parent=m.ReplyToId.HasValue?parents.GetValueOrDefault(m.ReplyToId.Value):null;rows.Add(new{
   m.Id,m.ChannelId,m.SenderId,SenderName=names.GetValueOrDefault(m.SenderId,"Former employee"),m.Body,m.ReplyToId,m.MentionIds,m.MentionEveryone,m.RequiresAcknowledgement,m.Pinned,m.Deleted,m.PurgedOn,m.Version,m.CreatedOn,m.EditedOn,
   IsMine=m.SenderId==Employee,CanEdit=!m.Deleted&&!m.RequiresAcknowledgement&&m.SenderId==Employee&&rights.Can("editOwn")&&m.CreatedOn.AddMinutes(EditMinutes)>DateTime.UtcNow,
   CanDelete=!m.Deleted&&(rights.Can("moderate")||m.SenderId==Employee&&rights.Can("deleteOwn")&&m.CreatedOn.AddMinutes(EditMinutes)>DateTime.UtcNow),
   Parent=parent is null?null:new{parent.Id,SenderName=names.GetValueOrDefault(parent.SenderId,"Former employee"),Body=parent.PurgedOn.HasValue?"Removed by retention policy":parent.Deleted?"Message removed":parent.Body[..Math.Min(180,parent.Body.Length)]},
   Attachments=m.Deleted?[]:attachments.Where(a=>a.MessageId==m.Id).Select(a=>new{a.Id,a.Name,a.Size,a.Width,a.Height,a.Kind,a.ContentType,a.ScanStatus,a.ScannedOn}).ToList(),
   Reactions=m.Deleted?[]:reactions.Where(r=>r.MessageId==m.Id).GroupBy(r=>r.Emoji).Select(g=>new{Emoji=g.Key,Count=g.Count(),Mine=g.Any(r=>r.EmployeeId==Employee)}).ToList(),
   Acknowledged=notices.Any(n=>n.MessageId==m.Id&&n.EmployeeId==Employee&&n.AcknowledgedOn.HasValue),
   CanAcknowledge=!m.Deleted&&m.RequiresAcknowledgement&&rights.Can("acknowledge")&&notices.Any(n=>n.MessageId==m.Id&&n.EmployeeId==Employee&&n.AcknowledgedOn==null),
   AcknowledgementTotal=m.RequiresAcknowledgement&&(m.SenderId==Employee||rights.Can("publish"))?(int?)notices.Count(n=>n.MessageId==m.Id):null,
   AcknowledgementCount=m.RequiresAcknowledgement&&(m.SenderId==Employee||rights.Can("publish"))?(int?)notices.Count(n=>n.MessageId==m.Id&&n.AcknowledgedOn.HasValue):null
  });}
  return rows;
 }
 private static string AudienceToken(long channel,IEnumerable<int> members)=>Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(channel+":"+string.Join(",",members.Order()))));
 public async Task<object> Audience(long channelId){
  var s=await policy.Load();var c=s.Require(Employee,channelId);var r=s.Rights(Employee,c);if(!r.Can("publish")&&!r.Can("mentionAll"))throw new MeetingAccessException(403,"Your chat role cannot notify everyone.");
  var members=s.Members(c);return new{Count=members.Count,Token=AudienceToken(channelId,members.Select(p=>p.EmployeeId)),People=members.Select(p=>new{p.EmployeeId,p.EmployeeName}).Take(500).ToList()};
 }
 public Task<object> Send(long channelId,ChatSendRequest r)=>Write(async()=>{
  var s=await policy.Load();var c=s.Require(Employee,channelId,r.ReplyToId.HasValue?"reply":cPermission(s,channelId));var rights=s.Rights(Employee,c);
  var existing=await db.Messages.AsNoTracking().SingleOrDefaultAsync(m=>m.SenderId==Employee&&m.ClientId==r.ClientId);
  if(existing is not null){if(existing.ChannelId!=channelId)throw new RequestConflictException("This send identifier belongs to a different conversation.");return (await Views([existing],s,c)).Single();}
  if(r.ClientId==Guid.Empty)throw new RequestValidationException("A send identifier is required.");
  var text=Body(r.Body);if(text.Length==0&&r.AttachmentIds.Length==0)throw new RequestValidationException("Write a message or attach a file.");
  if(r.AttachmentIds.Distinct().Count()!=r.AttachmentIds.Length||r.AttachmentIds.Length>3)throw new RequestValidationException("Attach up to three different files.");
  var files=await db.Attachments.Where(a=>r.AttachmentIds.Contains(a.Id)&&a.OwnerId==Employee&&a.ChannelId==channelId&&a.MessageId==null).ToListAsync();
  if(files.Count!=r.AttachmentIds.Length||files.Any(f=>f.CreatedOn<DateTime.UtcNow.AddHours(-24)))throw new RequestValidationException("An attachment is unavailable. Upload it again.");
  if(files.Count>0&&!rights.Can("upload"))throw new MeetingAccessException(403,"Your chat role cannot share attachments.");
  foreach(var document in files.Where(f=>f.Kind=="Document"))await CheckedDocument(document);
  FacilityChatMessage? parent=null;if(r.ReplyToId.HasValue){parent=await db.Messages.SingleOrDefaultAsync(m=>m.Id==r.ReplyToId&&m.ChannelId==channelId&&!m.Deleted&&m.ReplyToId==null)??throw new RequestValidationException("Reply to an available top-level message.");}
  if(r.RequiresAcknowledgement&&(c.Kind!="Announcements"||r.ReplyToId.HasValue))throw new RequestValidationException("Acknowledgements are available for new announcements.");
  var members=s.Members(c);if(r.MentionIds.Length>20||r.MentionIds.Length>0&&!rights.Can("mention")||r.MentionIds.Any(id=>!members.Any(p=>p.EmployeeId==id)))throw new RequestValidationException("Mention only people who can read this channel (maximum 20).");
  if(r.MentionEveryone&&!rights.Can("mentionAll"))throw new MeetingAccessException(403,"Your chat role cannot mention everyone.");
  var all=c.Kind=="Announcements"&&!r.ReplyToId.HasValue||r.MentionEveryone;
  if(all&&r.AudienceToken!=AudienceToken(channelId,members.Select(p=>p.EmployeeId)))throw new RequestConflictException("Review the current audience before sending to everyone.");
  if(await db.Messages.CountAsync(m=>m.SenderId==Employee&&m.CreatedOn>DateTime.UtcNow.AddMinutes(-1))>=30)throw new RequestConflictException("Too many messages. Wait a minute before sending more.");
  var row=new FacilityChatMessage{ChannelId=channelId,SenderId=Employee,ClientId=r.ClientId,Body=text,ReplyToId=r.ReplyToId,MentionIds=r.MentionIds.Distinct().ToArray(),MentionEveryone=r.MentionEveryone,RequiresAcknowledgement=r.RequiresAcknowledgement,CreatedOn=DateTime.UtcNow};
  db.Messages.Add(row);await db.SaveChangesAsync();foreach(var file in files)file.MessageId=row.Id;
  var recipients=all?members.Select(p=>p.EmployeeId):r.MentionIds.Concat(parent is null?[]:new[]{parent.SenderId}).Where(id=>members.Any(p=>p.EmployeeId==id));
  foreach(var id in recipients.Distinct().Where(id=>id!=Employee))db.Notices.Add(new(){MessageId=row.Id,EmployeeId=id,Kind=r.RequiresAcknowledgement?"Acknowledgement":all?"Announcement":r.MentionIds.Contains(id)?"Mention":"Reply"});
  Changed(channelId);await db.SaveChangesAsync();return (await Views([row],s,c)).Single();
 });
 private static string cPermission(ChatAccessSnapshot s,long id)=>s.Channels.FirstOrDefault(c=>c.Id==id)?.Kind=="Announcements"?"publish":"send";
 public Task<bool> Edit(long id,ChatEditRequest r)=>Write(async()=>{
  var row=await db.Messages.SingleOrDefaultAsync(m=>m.Id==id)??throw new MeetingAccessException(404);var s=await policy.Load();s.Require(Employee,row.ChannelId,"editOwn");FacilityService.Version(row.Version,r.Version);
  if(row.Deleted||row.SenderId!=Employee||row.RequiresAcknowledgement||row.CreatedOn.AddMinutes(EditMinutes)<=DateTime.UtcNow)throw new RequestConflictException("This message can no longer be edited.");
  var text=Body(r.Body);if(text.Length==0)throw new RequestValidationException("Edited messages need text.");
  db.Revisions.Add(new(){MessageId=id,ActorId=Employee,OldBody=row.Body,Reason="Author edit",CreatedOn=DateTime.UtcNow});row.Body=text;row.EditedOn=DateTime.UtcNow;row.Version++;Changed(row.ChannelId);return true;
 });
 public Task<bool> Delete(long id,ChatReasonRequest r)=>Write(async()=>{
  var row=await db.Messages.SingleOrDefaultAsync(m=>m.Id==id)??throw new MeetingAccessException(404);var s=await policy.Load();var c=s.Require(Employee,row.ChannelId);var rights=s.Rights(Employee,c);FacilityService.Version(row.Version,r.Version);
  if(row.Deleted||!(rights.Can("moderate")||row.SenderId==Employee&&rights.Can("deleteOwn")&&row.CreatedOn.AddMinutes(EditMinutes)>DateTime.UtcNow))throw new MeetingAccessException(403,"You cannot remove this message.");
  var reason=Reason(r.Reason);db.Revisions.Add(new(){MessageId=id,ActorId=Employee,OldBody=row.Body,Reason=reason,CreatedOn=DateTime.UtcNow});
  row.Body="";row.Deleted=true;row.Pinned=false;row.Version++;row.MentionIds=[];await facilities.Audit("ChatMessageRemoved","ChatMessage",id,new{Reason=reason,row.ChannelId});Changed(row.ChannelId);return true;
 });
 public Task<bool> Pin(long id,ChatToggleRequest r)=>Write(async()=>{
  var row=await db.Messages.SingleOrDefaultAsync(m=>m.Id==id&&!m.Deleted)??throw new MeetingAccessException(404);var s=await policy.Load();s.Require(Employee,row.ChannelId,"pin");FacilityService.Version(row.Version,r.Version);
  if(r.Active&&!row.Pinned&&await db.Messages.CountAsync(m=>m.ChannelId==row.ChannelId&&m.Pinned&&!m.Deleted)>=10)throw new RequestConflictException("Unpin a message first. A channel can have ten pinned messages.");
  row.Pinned=r.Active;row.Version++;Changed(row.ChannelId);await facilities.Audit("ChatPinChanged","ChatMessage",id,new{r.Active,row.ChannelId});return true;
 });
 public Task<bool> React(long id,ChatReactionRequest r)=>Write(async()=>{
  if(!new[]{"👍","✅","❤️","👀"}.Contains(r.Emoji))throw new RequestValidationException("Choose a supported reaction.");
  var message=await db.Messages.SingleOrDefaultAsync(m=>m.Id==id&&!m.Deleted)??throw new MeetingAccessException(404);(await policy.Load()).Require(Employee,message.ChannelId,"react");
  var row=await db.Reactions.SingleOrDefaultAsync(x=>x.MessageId==id&&x.EmployeeId==Employee&&x.Emoji==r.Emoji);
  if(r.Active&&row is null)db.Reactions.Add(new(){MessageId=id,EmployeeId=Employee,Emoji=r.Emoji});else if(!r.Active&&row is not null)db.Reactions.Remove(row);Changed(message.ChannelId);return true;
 });
 public Task<bool> Read(long channel,long through)=>Write(async()=>{
  (await policy.Load()).Require(Employee,channel);if(!await db.Messages.AnyAsync(m=>m.Id==through&&m.ChannelId==channel))throw new RequestValidationException("Choose an existing message.");
  var row=await db.Reads.SingleOrDefaultAsync(r=>r.EmployeeId==Employee&&r.ChannelId==channel);
  if(row is null)db.Reads.Add(new(){EmployeeId=Employee,ChannelId=channel,LastMessageId=through});else row.LastMessageId=Math.Max(row.LastMessageId,through);
  var ids=db.Messages.Where(m=>m.ChannelId==channel&&m.Id<=through).Select(m=>m.Id);await db.Notices.Where(n=>n.EmployeeId==Employee&&ids.Contains(n.MessageId)&&n.SeenOn==null).ExecuteUpdateAsync(u=>u.SetProperty(n=>n.SeenOn,DateTime.UtcNow));return true;
 });
 public Task<bool> Acknowledge(long id)=>Write(async()=>{
  var m=await db.Messages.SingleOrDefaultAsync(m=>m.Id==id&&!m.Deleted&&m.RequiresAcknowledgement)??throw new MeetingAccessException(404);(await policy.Load()).Require(Employee,m.ChannelId,"acknowledge");
  var notice=await db.Notices.SingleOrDefaultAsync(n=>n.MessageId==id&&n.EmployeeId==Employee)??throw new MeetingAccessException(404);
  notice.AcknowledgedOn??=DateTime.UtcNow;notice.SeenOn??=DateTime.UtcNow;Changed(m.ChannelId);return true;
 });
 public async Task<object> Notices(){
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();var s=await policy.Load();var ids=s.Channels.Where(c=>s.Rights(Employee,c).Can("read")).Select(c=>c.Id).ToArray();
  var rows=await(from n in db.Notices.AsNoTracking() join m in db.Messages.AsNoTracking() on n.MessageId equals m.Id
   where n.EmployeeId==Employee&&ids.Contains(m.ChannelId)&&!m.Deleted orderby n.Id descending
   select new{n.Id,n.MessageId,m.ChannelId,n.Kind,n.SeenOn,n.AcknowledgedOn,m.Body,m.CreatedOn,m.RequiresAcknowledgement}).Take(100).ToListAsync();await tx.CommitAsync();return rows;
 }
 public Task<FacilityChatChannel> SaveChannel(long? id,ChatChannelRequest r)=>Write(async()=>{
  await facilities.EnsureAdministrator();
  if(r.Kind is not ("Discussion" or "Announcements"))throw new RequestValidationException("Choose a discussion or announcement channel.");
  var all=await db.Facilities.AsNoTracking().ToListAsync();if(!FacilityService.ActivePath(all,r.FacilityId))throw new RequestValidationException("Choose an active facility.");
  if(r.MemberRoleId.HasValue&&!await db.Roles.AnyAsync(x=>x.Id==r.MemberRoleId&&x.Active))throw new RequestValidationException("Choose an active member role.");
  var name=r.Name.Trim();if(name.Length==0||name.Length>120||name.Any(char.IsControl))throw new RequestValidationException("Enter a channel name on one line.");
  var row=id.HasValue?await db.Channels.SingleOrDefaultAsync(c=>c.Id==id&&(c.Kind=="Discussion"||c.Kind=="Announcements"))??throw new MeetingAccessException(404):new FacilityChatChannel();
  if(id.HasValue){FacilityService.Version(row.Version,r.Version);if(row.FacilityId!=r.FacilityId||row.Kind!=r.Kind)throw new RequestConflictException("A channel keeps its original facility and mode. Create a new channel to change these.");row.Version++;}
  row.Name=name;row.FacilityId=r.FacilityId;row.Kind=r.Kind;row.MemberRoleId=r.MemberRoleId;row.IncludeDescendants=r.IncludeDescendants;row.Active=r.Active;
  if(!id.HasValue)db.Channels.Add(row);await db.SaveChangesAsync();Changed(row.Id);await facilities.Audit("ChatChannelSaved","ChatChannel",row.Id,new{row.Name,row.FacilityId,row.Kind,row.IncludeDescendants,row.MemberRoleId,row.Active});return row;
 },true);
 public async Task<object> Admin(){
  if(!actor.IsAdministrator)throw new MeetingAccessException(403);
  return new{Channels=await db.Channels.AsNoTracking().Where(c=>(c.Kind=="Discussion"||c.Kind=="Announcements")).OrderBy(c=>c.Name).ToListAsync(),
   Restrictions=await db.Restrictions.AsNoTracking().Where(r=>r.Active).OrderByDescending(r=>r.Id).Take(200).ToListAsync()};
 }
 public async Task<object> Preview(int employee,long channel){if(!actor.IsAdministrator)throw new MeetingAccessException(403);var s=await policy.Load();var c=s.Channels.SingleOrDefault(c=>c.Id==channel)??throw new MeetingAccessException(404);var r=s.Rights(employee,c);return new{EmployeeId=employee,ChannelId=channel,CanRead=r.Can("read"),Permissions=r.Permissions.Order().ToArray(),r.Rank,Explanation=r.Restriction??(r.Can("read")?"Allowed by current member role or facility role grants.":"No active role grants access to this channel.")};}
 public Task<FacilityChatChannel> Direct(long sourceId,int target)=>Write(async()=>{
  var s=await policy.Load();var source=s.Require(Employee,sourceId,"directMessage");
  if(source.Kind is not ("Discussion" or "Announcements")||target==Employee||!s.Rights(target,source).Can("directMessage"))throw new RequestValidationException("Choose a colleague with direct-message permission in this channel.");
  var a=Math.Min(Employee,target);var b=Math.Max(Employee,target);var existing=await db.Channels.SingleOrDefaultAsync(c=>c.SourceChannelId==sourceId&&c.DirectEmployeeA==a&&c.DirectEmployeeB==b);
  if(existing is not null)return existing;
  var row=new FacilityChatChannel{FacilityId=source.FacilityId,Name=s.Name(a)+" & "+s.Name(b),Kind="Direct",SourceChannelId=sourceId,DirectEmployeeA=a,DirectEmployeeB=b};
  if(row.Name.Length>120)row.Name=row.Name[..120];db.Channels.Add(row);await db.SaveChangesAsync();Changed(row.Id);return row;
 });
}
public sealed class ChatAuthor {public int EmployeeId {get;set;}public string EmployeeName {get;set;}="";}
public class ChatSendRequest {
 public Guid ClientId {get;set;}[Required(AllowEmptyStrings=true),StringLength(4000,MinimumLength=0)]public string Body {get;set;}="";public long? ReplyToId {get;set;}
 [Required,MaxLength(20)]public int[] MentionIds {get;set;}=[];public bool MentionEveryone {get;set;}public bool RequiresAcknowledgement {get;set;}public string? AudienceToken {get;set;}
 [Required,MaxLength(3)]public Guid[] AttachmentIds {get;set;}=[];
}
public class ChatEditRequest:FacilityVersionRequest {[Required,StringLength(4000)]public string Body {get;set;}="";}
public class ChatReasonRequest:FacilityVersionRequest {[Required,StringLength(500,MinimumLength=3)]public string Reason {get;set;}="";}
public class ChatToggleRequest:FacilityVersionRequest {public bool Active {get;set;}}
public class ChatReactionRequest { [Required,StringLength(16)]public string Emoji {get;set;}="";public bool Active {get;set;} }
public class ChatReadRequest { [Range(1,long.MaxValue)]public long Through {get;set;} }
public class ChatChannelRequest:FacilityVersionRequest { [Required,StringLength(120)]public string Name {get;set;}="";[Range(1,long.MaxValue)]public long FacilityId {get;set;}public string Kind {get;set;}="Discussion";public bool IncludeDescendants {get;set;}public long? MemberRoleId {get;set;}public bool Active {get;set;}=true; }
public class ChatDirectRequest { [Range(1,int.MaxValue)]public int EmployeeId {get;set;} }
