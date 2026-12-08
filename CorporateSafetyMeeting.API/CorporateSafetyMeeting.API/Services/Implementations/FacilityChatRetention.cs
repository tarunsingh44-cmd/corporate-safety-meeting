using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed partial class FacilityChatService
{
 private const int RetentionBatchSize=500;
 private IDataProtector RetentionProtector=>protection.CreateProtector("SafetyMeet.ChatRetention.Preview.v1");
 private sealed record RetentionTicket(Guid Id,int Actor,long Source,int PolicyVersion,long StateVersion,DateTime Cutoff,DateTime Expires,string Digest);
 private sealed record RetentionBatch(List<FacilityChatMessage> Rows,List<FacilityChatAttachment> Files,int Revisions,int Reactions,int Notices,string Digest);
 private async Task<FacilityChatChannel> RetentionSource(long id)=>await db.Channels.AsNoTracking().SingleOrDefaultAsync(c=>c.Id==id&&(c.Kind=="Discussion"||c.Kind=="Announcements"))??throw new MeetingAccessException(404);
 private async Task<FacilityChatRetentionPolicy> ActiveRetention(long id)=>await db.RetentionPolicies.AsNoTracking().SingleOrDefaultAsync(p=>p.SourceChannelId==id&&p.Enabled)??throw new RequestConflictException("Reviewed cleanup is disabled for this conversation. Save its policy first.");
 private async Task<long[]> RetentionScope(long source,bool includePrivate)=>await db.Channels.AsNoTracking()
  .Where(c=>c.Id==source||includePrivate&&c.SourceChannelId==source&&(c.Kind=="Direct"||c.Kind=="Group")).Select(c=>c.Id).ToArrayAsync();
 private IQueryable<FacilityChatMessage> OldMessages(long[] ids,DateTime cutoff)=>db.Messages.AsNoTracking().Where(m=>ids.Contains(m.ChannelId)&&m.CreatedOn<cutoff&&m.PurgedOn==null);
 private IQueryable<FacilityChatMessage> EligibleMessages(long[] ids,DateTime cutoff)=>OldMessages(ids,cutoff).Where(m=>!m.Pinned&&!m.RequiresAcknowledgement&&!db.Reports.Any(r=>r.MessageId==m.Id));
 private async Task<RetentionBatch> RetentionSnapshot(long[] channels,DateTime cutoff) {
  var rows=await EligibleMessages(channels,cutoff).OrderBy(m=>m.CreatedOn).ThenBy(m=>m.Id).Take(RetentionBatchSize).ToListAsync();var ids=rows.Select(m=>m.Id).ToArray();
  var files=await db.Attachments.AsNoTracking().Where(a=>a.MessageId.HasValue&&ids.Contains(a.MessageId.Value)).OrderBy(a=>a.Id).ToListAsync();
  var revisions=await db.Revisions.CountAsync(r=>ids.Contains(r.MessageId));var reactions=await db.Reactions.CountAsync(r=>ids.Contains(r.MessageId));var notices=await db.Notices.CountAsync(r=>ids.Contains(r.MessageId));
  var signature=JsonSerializer.Serialize(new{Messages=rows.Select(m=>new{m.Id,m.Version,m.ChannelId,m.CreatedOn}),Files=files.Select(f=>new{f.Id,f.MessageId,f.Kind,f.Size}),revisions,reactions,notices});
  return new(rows,files,revisions,reactions,notices,Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(signature))));
 }
 public async Task<object> RetentionOverview() {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();await facilities.EnsureAdministrator();
  var sources=await db.Channels.AsNoTracking().Where(c=>c.Kind=="Discussion"||c.Kind=="Announcements").OrderBy(c=>c.Name).ToListAsync();var all=await db.Facilities.AsNoTracking().ToListAsync();
  var policies=await db.RetentionPolicies.AsNoTracking().ToDictionaryAsync(p=>p.SourceChannelId);
  var result=new{Channels=sources.Select(c=>new{c.Id,c.Name,c.Active,FacilityPath=FacilityService.Path(all,c.FacilityId),Policy=new{Enabled=policies.GetValueOrDefault(c.Id)?.Enabled??false,Days=policies.GetValueOrDefault(c.Id)?.Days??365,IncludePrivate=policies.GetValueOrDefault(c.Id)?.IncludePrivate??false,Version=policies.GetValueOrDefault(c.Id)?.Version??0}}),
   PendingFiles=await db.FileDeletions.CountAsync(j=>j.CompletedOn==null),FailedFiles=await db.FileDeletions.CountAsync(j=>j.CompletedOn==null&&j.Error!=null)};
  await tx.CommitAsync();return result;
 }
 public Task<FacilityChatRetentionPolicy> SaveRetention(long id,ChatRetentionPolicyRequest r)=>Write(async()=>{
  await facilities.EnsureAdministrator();await RetentionSource(id);var reason=Reason(r.Reason);
  if(r.Days<1||r.Days>3650)throw new RequestValidationException("Choose 1–3,650 days to retain messages.");
  var row=await db.RetentionPolicies.SingleOrDefaultAsync(p=>p.SourceChannelId==id);
  FacilityService.Version(row?.Version??0,r.Version);
  var before=row is null?null:new{row.Enabled,row.Days,row.IncludePrivate,row.Version};
  if(row is null){row=new(){SourceChannelId=id};db.RetentionPolicies.Add(row);}else row.Version++;
  row.Enabled=r.Enabled;row.Days=r.Days;row.IncludePrivate=r.IncludePrivate;row.ChangedBy=Employee;row.ChangedOn=DateTime.UtcNow;
  await facilities.Audit("ChatRetentionPolicySaved","ChatChannel",id,new{Before=before,After=new{row.Enabled,row.Days,row.IncludePrivate,row.Version},Reason=reason});return row;
 },true);
 public async Task<object> PreviewRetention(long id) {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();await facilities.EnsureAdministrator();
  var source=await RetentionSource(id);var rule=await ActiveRetention(id);var channels=await RetentionScope(id,rule.IncludePrivate);
  var cutoff=DateTime.UtcNow.AddDays(-rule.Days);var expires=DateTime.UtcNow.AddMinutes(10);var batch=await RetentionSnapshot(channels,cutoff);
  var eligible=await EligibleMessages(channels,cutoff).CountAsync();var old=OldMessages(channels,cutoff);
  var ticket=new RetentionTicket(Guid.NewGuid(),Employee,id,rule.Version,await db.State.Select(s=>s.Version).SingleAsync(),cutoff,expires,batch.Digest);
  // Aggregate counts only: no private channel names, authors, message bodies or filenames are exposed.
  var result=new{SourceId=id,SourceName=source.Name,rule.Version,rule.Days,rule.IncludePrivate,Cutoff=cutoff,ExpiresAt=expires,Eligible=eligible,Protected=await old.CountAsync()-eligible,
   Pinned=await old.CountAsync(m=>m.Pinned),Reported=await old.CountAsync(m=>db.Reports.Any(r=>r.MessageId==m.Id)),Acknowledgements=await old.CountAsync(m=>m.RequiresAcknowledgement),
   Batch=new{Messages=batch.Rows.Count,Images=batch.Files.Count(f=>f.Kind=="Image"),Documents=batch.Files.Count(f=>f.Kind=="Document"),Bytes=batch.Files.Sum(f=>f.Size),batch.Revisions,batch.Reactions,batch.Notices,PrivateMessages=batch.Rows.Count(m=>m.ChannelId!=id)},
   HasMore=eligible>batch.Rows.Count,Token=batch.Rows.Count==0?null:RetentionProtector.Protect(JsonSerializer.Serialize(ticket))};
  await tx.CommitAsync();return result;
 }
 public async Task<FacilityChatRetentionRun> ApplyRetention(long id,ChatRetentionApplyRequest r) {
  var result=await Write(async()=>{
   await facilities.EnsureAdministrator();
   if(!r.Confirmed||r.Confirmation!="REMOVE CONTENT")throw new RequestValidationException("Confirm the preview and type REMOVE CONTENT to continue.");
   var reason=Reason(r.Reason);RetentionTicket ticket;
   try{ticket=JsonSerializer.Deserialize<RetentionTicket>(RetentionProtector.Unprotect(r.Token))??throw new JsonException();}
   catch(Exception e)when(e is CryptographicException or JsonException or ArgumentException or FormatException){throw new RequestValidationException("The cleanup preview is invalid. Generate a new preview.");}
   if(ticket.Actor!=Employee||ticket.Source!=id)throw new MeetingAccessException(403,"Use a cleanup preview created by your own account for this conversation.");
   var prior=await db.RetentionRuns.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==ticket.Id);if(prior is not null)return prior;
   if(ticket.Expires<DateTime.UtcNow)throw new RequestConflictException("The cleanup preview expired. Review a new preview.");
   await RetentionSource(id);var rule=await ActiveRetention(id);
   if(rule.Version!=ticket.PolicyVersion||(await db.State.Select(s=>s.Version).SingleAsync())!=ticket.StateVersion)throw new RequestConflictException("The policy or access settings changed. Review a new preview.");
   var scope=await RetentionScope(id,rule.IncludePrivate);var batch=await RetentionSnapshot(scope,ticket.Cutoff);
   if(batch.Digest!=ticket.Digest||batch.Rows.Count==0)throw new RequestConflictException("The selected content changed. Review a new preview.");
   var now=DateTime.UtcNow;var ids=batch.Rows.Select(m=>m.Id).ToArray();
   var run=new FacilityChatRetentionRun{Id=ticket.Id,SourceChannelId=id,ActorId=Employee,PolicyVersion=rule.Version,Days=rule.Days,IncludePrivate=rule.IncludePrivate,Cutoff=ticket.Cutoff,CreatedOn=now,Reason=reason,
    Messages=ids.Length,Attachments=batch.Files.Count,Bytes=batch.Files.Sum(f=>f.Size),Revisions=batch.Revisions,Reactions=batch.Reactions,Notices=batch.Notices};
   db.RetentionRuns.Add(run);await db.SaveChangesAsync();
   foreach(var file in batch.Files)QueueFileDeletion(file,run.Id);
   await db.Attachments.Where(a=>a.MessageId.HasValue&&ids.Contains(a.MessageId.Value)).ExecuteDeleteAsync();
   await db.Revisions.Where(x=>ids.Contains(x.MessageId)).ExecuteDeleteAsync();await db.Reactions.Where(x=>ids.Contains(x.MessageId)).ExecuteDeleteAsync();await db.Notices.Where(x=>ids.Contains(x.MessageId)).ExecuteDeleteAsync();
   await db.Messages.Where(m=>ids.Contains(m.Id)).ExecuteUpdateAsync(u=>u.SetProperty(m=>m.Body,"").SetProperty(m=>m.Deleted,true).SetProperty(m=>m.PurgedOn,now).SetProperty(m=>m.MentionIds,Array.Empty<int>()).SetProperty(m=>m.MentionEveryone,false).SetProperty(m=>m.Version,m=>m.Version+1));
   foreach(var channel in batch.Rows.Select(m=>m.ChannelId).Distinct())Changed(channel);
   await facilities.Audit("ChatRetentionApplied","ChatChannel",id,new{run.Id,run.PolicyVersion,run.Cutoff,run.Messages,run.Attachments,run.Bytes,run.Revisions,run.Reactions,run.Notices,run.IncludePrivate,Reason=reason});return run;
  });
  // Bytes are removed only from the committed queue; rollback can never destroy a retained file.
  await DrainChatFiles();return result;
 }
 public async Task<object> RetentionHistory(long id) {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();await facilities.EnsureAdministrator();await RetentionSource(id);
  var runs=await db.RetentionRuns.AsNoTracking().Where(x=>x.SourceChannelId==id).OrderByDescending(x=>x.CreatedOn).Take(20).ToListAsync();
  var ids=runs.Select(r=>r.Id).ToArray();var pending=await db.FileDeletions.Where(j=>j.RunId.HasValue&&ids.Contains(j.RunId.Value)&&j.CompletedOn==null).GroupBy(j=>j.RunId!.Value).Select(g=>new{Id=g.Key,Count=g.Count()}).ToDictionaryAsync(x=>x.Id,x=>x.Count);
  var actors=runs.Select(r=>r.ActorId).Distinct().ToArray();var names=await db.Database.SqlQuery<ChatAuthor>($"""SELECT "EmployeeId","EmployeeName" FROM "Employees" WHERE "EmployeeId"=ANY({actors})""").ToDictionaryAsync(x=>x.EmployeeId,x=>x.EmployeeName);
  var result=runs.Select(r=>new{r.Id,r.CreatedOn,r.ActorId,ActorName=names.GetValueOrDefault(r.ActorId,"Former employee"),r.Days,r.IncludePrivate,r.Cutoff,r.Reason,r.Messages,r.Attachments,r.Bytes,r.Revisions,r.Reactions,r.Notices,PendingFiles=pending.GetValueOrDefault(r.Id)}).ToList();
  await tx.CommitAsync();return result;
 }
 private void QueueFileDeletion(FacilityChatAttachment file,Guid? run=null)=>db.FileDeletions.Add(new(){Id=file.Id,RunId=run,Kind=file.Kind,Size=file.Size,QueuedOn=DateTime.UtcNow});
 public async Task<object> RetryChatFiles(){await CurrentSession();await facilities.EnsureAdministrator();await DrainChatFiles(true);return new{Pending=await db.FileDeletions.CountAsync(j=>j.CompletedOn==null)};}
 internal async Task DrainChatFiles(bool force=false) {
  await using var tx=await db.Database.BeginTransactionAsync();await WriteLocks.Facilities(db);await WriteLocks.Chat(db);var now=DateTime.UtcNow;
  var jobs=await db.FileDeletions.Where(j=>j.CompletedOn==null&&(force||j.LastAttemptOn==null||j.LastAttemptOn<now.AddMinutes(-1))).OrderBy(j=>j.QueuedOn).Take(100).ToListAsync();
  foreach(var job in jobs){
   job.Attempts=Math.Min(job.Attempts,int.MaxValue-1)+1;job.LastAttemptOn=now;
   if(await db.Attachments.AnyAsync(a=>a.Id==job.Id)){job.Error="AttachmentStillReferenced";continue;}
   try{
    if(job.Kind is not ("Image" or "Document"))throw new IOException();
    var root=Path.GetFullPath(StorageRoot)+Path.DirectorySeparatorChar;var path=Path.GetFullPath(job.Kind=="Document"?DocumentPath(job.Id):ImagePath(job.Id));
    if(!path.StartsWith(root,OperatingSystem.IsWindows()?StringComparison.OrdinalIgnoreCase:StringComparison.Ordinal))throw new IOException();
    File.Delete(path);job.CompletedOn=now;job.Error=null;
   }catch(Exception e)when(e is IOException or UnauthorizedAccessException or System.Security.SecurityException){job.Error="StorageUnavailable";}
  }
  await db.SaveChangesAsync();await tx.CommitAsync();
 }
}
public sealed class ChatRetentionPolicyRequest {
 [Range(0,int.MaxValue)]public int Version {get;set;} public bool Enabled {get;set;}
 [Range(1,3650)]public int Days {get;set;}=365;public bool IncludePrivate {get;set;}
 [Required,StringLength(500,MinimumLength=3)]public string Reason {get;set;}="";
}
public sealed class ChatRetentionApplyRequest {
 [Required,StringLength(12000)]public string Token {get;set;}="";public bool Confirmed {get;set;}
 [Required]public string Confirmation {get;set;}="";
 [Required,StringLength(500,MinimumLength=3)]public string Reason {get;set;}="";
}
