using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;
public sealed partial class FacilityChatService
{
 public Task<FacilityChatRestriction> Restrict(ChatRestrictionRequest r)=>Write(async()=>{
  if(r.Kind is not ("ReadOnly" or "Suspended")||r.ChannelId.HasValue&&r.FacilityId.HasValue)throw new RequestValidationException("Choose one restriction scope and a supported restriction.");
  var reason=Reason(r.Reason);if(r.ExpiresAt.HasValue&&r.ExpiresAt<=DateTime.UtcNow)throw new RequestValidationException("Expiry must be in the future.");
  var s=await policy.Load();if(r.EmployeeId==Employee||s.People.FirstOrDefault(p=>p.EmployeeId==r.EmployeeId)?.AccountId==1)throw new RequestValidationException("You cannot restrict yourself or the workspace owner.");
  await facilities.ActiveEmployee(r.EmployeeId);
  if(actor.IsAdministrator)await facilities.EnsureAdministrator();
  else{
   if(!r.ChannelId.HasValue)throw new MeetingAccessException(403,"Facility and global restrictions require an application administrator.");
   var c=s.Require(Employee,r.ChannelId.Value,"restrict");
   if(s.Rights(Employee,c).Rank<=s.Rights(r.EmployeeId,c).Rank)throw new MeetingAccessException(403,"You can restrict only people below your moderation rank.");
  }
  if(r.ChannelId.HasValue&&!s.Channels.Any(c=>c.Id==r.ChannelId&&c.Kind!="Direct"))throw new RequestValidationException("Choose a facility channel.");
  if(r.FacilityId.HasValue&&!s.Facilities.Any(f=>f.Id==r.FacilityId))throw new RequestValidationException("Choose a facility.");
  var row=new FacilityChatRestriction{EmployeeId=r.EmployeeId,FacilityId=r.FacilityId,ChannelId=r.ChannelId,Kind=r.Kind,Reason=reason,ExpiresAt=r.ExpiresAt,CreatedBy=Employee,CreatedOn=DateTime.UtcNow};
  db.Restrictions.Add(row);await db.SaveChangesAsync();await facilities.Audit("ChatRestrictionAdded","ChatRestriction",row.Id,new{row.EmployeeId,row.FacilityId,row.ChannelId,row.Kind,row.Reason,row.ExpiresAt});return row;
 },true);
 public Task<bool> Unrestrict(long id,ChatReasonRequest r)=>Write(async()=>{
  var row=await db.Restrictions.SingleOrDefaultAsync(x=>x.Id==id)??throw new MeetingAccessException(404);FacilityService.Version(row.Version,r.Version);
  if(actor.IsAdministrator)await facilities.EnsureAdministrator();
  else{var s=await policy.Load();if(!row.ChannelId.HasValue)throw new MeetingAccessException(403);var c=s.Require(Employee,row.ChannelId.Value,"restrict");if(s.Rights(Employee,c).Rank<=s.Rights(row.EmployeeId,c).Rank)throw new MeetingAccessException(403);}
  row.Active=false;row.Version++;await facilities.Audit("ChatRestrictionRemoved","ChatRestriction",id,new{Reason=Reason(r.Reason)});return true;
 },true);
 public Task<FacilityChatReport> Report(long messageId,ChatReasonRequest r)=>Write(async()=>{
  var m=await db.Messages.AsNoTracking().SingleOrDefaultAsync(m=>m.Id==messageId&&!m.Deleted)??throw new MeetingAccessException(404);(await policy.Load()).Require(Employee,m.ChannelId);
  var existing=await db.Reports.SingleOrDefaultAsync(x=>x.MessageId==messageId&&x.ReporterId==Employee&&x.ResolvedOn==null);if(existing is not null)return existing;
  if(await db.Reports.CountAsync(x=>x.ReporterId==Employee&&x.CreatedOn>DateTime.UtcNow.AddDays(-1))>=20)throw new RequestConflictException("Your daily report limit has been reached.");
  var row=new FacilityChatReport{MessageId=messageId,ReporterId=Employee,Reason=Reason(r.Reason),CreatedOn=DateTime.UtcNow,SnapshotBody=m.Body};
  db.Reports.Add(row);await db.SaveChangesAsync();await facilities.Audit("ChatMessageReported","ChatReport",row.Id,new{messageId,m.ChannelId});Changed(m.ChannelId);return row;
 });
 public async Task<object> Moderation(long channelId){
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);await CurrentSession();var s=await policy.Load();var c=s.Require(Employee,channelId);var rights=s.Rights(Employee,c);
  if(!rights.Can("moderate")&&!rights.Can("restrict"))throw new MeetingAccessException(403,"Your role cannot moderate this channel.");
  // A facility moderator sees reported direct messages; private group reports stay inside that group.
  var sourceIds=s.Channels.Where(x=>x.Id==channelId||x.Kind=="Direct"&&x.SourceChannelId==channelId).Select(x=>x.Id).ToArray();
  var reports=rights.Can("moderate")?await(from r in db.Reports.AsNoTracking() join m in db.Messages.AsNoTracking() on r.MessageId equals m.Id
   where sourceIds.Contains(m.ChannelId) orderby r.Id descending select new{r.Id,r.MessageId,r.ReporterId,r.Reason,r.SnapshotBody,r.CreatedOn,r.ResolvedOn,r.Resolution,r.Version,m.ChannelId,SenderId=m.SenderId,Removed=m.Deleted}).Take(100).ToListAsync():[];
  var restrictions=rights.Can("restrict")?await db.Restrictions.AsNoTracking().Where(r=>r.ChannelId==channelId).OrderByDescending(r=>r.Id).Take(100).ToListAsync():[];
  await tx.CommitAsync();return new{Reports=reports,Restrictions=restrictions.Select(r=>new{r.Id,r.EmployeeId,EmployeeName=s.Name(r.EmployeeId),r.ChannelId,r.FacilityId,r.Kind,r.Reason,r.ExpiresAt,r.Active,r.Version})};
 }
 public Task<bool> Resolve(long id,ChatResolveRequest r)=>Write(async()=>{
  var report=await db.Reports.SingleOrDefaultAsync(r=>r.Id==id)??throw new MeetingAccessException(404);FacilityService.Version(report.Version,r.Version);
  var m=await db.Messages.SingleAsync(m=>m.Id==report.MessageId);var s=await policy.Load();var c=s.Channels.Single(x=>x.Id==m.ChannelId);
  s.Require(Employee,c.Kind=="Direct"?c.SourceChannelId!.Value:c.Id,"moderate");
  if(report.ResolvedOn.HasValue)throw new RequestConflictException("This report is already resolved.");
  var reason=Reason(r.Reason);if(r.RemoveMessage&&!m.Deleted){db.Revisions.Add(new(){MessageId=m.Id,ActorId=Employee,OldBody=m.Body,Reason=reason,CreatedOn=DateTime.UtcNow});m.Body="";m.Deleted=true;m.Pinned=false;m.MentionIds=[];m.Version++;Changed(m.ChannelId);}
  report.ResolvedOn=DateTime.UtcNow;report.ResolvedBy=Employee;report.Resolution=reason;report.Version++;await facilities.Audit("ChatReportResolved","ChatReport",id,new{r.RemoveMessage,Reason=reason});return true;
 });
 public async Task<object> History(long messageId){
  var m=await db.Messages.AsNoTracking().SingleOrDefaultAsync(m=>m.Id==messageId)??throw new MeetingAccessException(404);(await policy.Load()).Require(Employee,m.ChannelId,"moderate");
  return await db.Revisions.AsNoTracking().Where(r=>r.MessageId==messageId).OrderByDescending(r=>r.Id).Take(100).ToListAsync();
 }
}
public class ChatRestrictionRequest {
 [Range(1,int.MaxValue)]public int EmployeeId {get;set;}public long? FacilityId {get;set;}public long? ChannelId {get;set;}
 public string Kind {get;set;}="ReadOnly";[Required,StringLength(500,MinimumLength=3)]public string Reason {get;set;}="";public DateTime? ExpiresAt {get;set;}
}
public class ChatResolveRequest:ChatReasonRequest {public bool RemoveMessage {get;set;}}
