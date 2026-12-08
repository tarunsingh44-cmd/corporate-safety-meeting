using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed partial class FacilityChatService
{
 public async Task<object> Notifications(long? after)
 {
  if(after<0)throw new RequestValidationException("Invalid notification cursor.");
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
  await CurrentSession();var s=await policy.Load();
  var channels=s.Channels.Where(c=>s.Rights(Employee,c).Can("read")).OrderBy(c=>c.Id).ToList();
  var ids=channels.Select(c=>c.Id).ToArray();
  var preferences=await db.Preferences.AsNoTracking().Where(p=>p.EmployeeId==Employee&&ids.Contains(p.ChannelId)).ToDictionaryAsync(p=>p.ChannelId);
  var all=channels.Where(c=>preferences.GetValueOrDefault(c.Id)?.Mode=="All").Select(c=>c.Id).ToArray();
  var important=channels.Where(c=>(preferences.GetValueOrDefault(c.Id)?.Mode??"Mentions")=="Mentions").Select(c=>c.Id).ToArray();
  var direct=channels.Where(c=>c.Kind=="Direct"||c.Kind=="Group").Select(c=>c.Id).ToArray();
  // Unread markers and alert preferences are separate: muting never marks messages read.
  var unread=from m in db.Messages.AsNoTracking()
   where ids.Contains(m.ChannelId)&&!m.Deleted&&m.SenderId!=Employee
    && !db.Reads.Any(r=>r.EmployeeId==Employee&&r.ChannelId==m.ChannelId&&r.LastMessageId>=m.Id)
    && (all.Contains(m.ChannelId)||(important.Contains(m.ChannelId)&&(direct.Contains(m.ChannelId)
      ||db.Notices.Any(n=>n.EmployeeId==Employee&&n.MessageId==m.Id))))
   select m;
  var counts=await unread.GroupBy(m=>m.ChannelId).Select(g=>new{Id=g.Key,Count=g.Count()}).ToDictionaryAsync(g=>g.Id,g=>g.Count);
  var cursor=await db.Messages.Select(m=>(long?)m.Id).MaxAsync()??0;
  // Initial loads populate the badge quietly; bursts are coalesced to the newest message per channel.
  var updates=after.HasValue?await unread.Where(m=>m.Id>after.Value).GroupBy(m=>m.ChannelId)
   .Select(g=>new{ChannelId=g.Key,MessageId=g.Max(m=>m.Id)}).OrderByDescending(x=>x.MessageId).Take(20).ToListAsync():[];
  var result=new{EmployeeId=Employee,Cursor=cursor,Unread=counts.Values.Sum(),Channels=channels.Select(c=>new{
   c.Id,c.Name,c.Kind,Mode=preferences.GetValueOrDefault(c.Id)?.Mode??"Mentions",Version=preferences.GetValueOrDefault(c.Id)?.Version??0,
   Unread=counts.GetValueOrDefault(c.Id)}),
   Items=updates.Select(u=>new{u.ChannelId,u.MessageId,ChannelName=channels.Single(c=>c.Id==u.ChannelId).Name})};
  await tx.CommitAsync();return result;
 }
 public Task<object> NotificationPreference(long channel,ChatNotificationPreferenceRequest request)=>Write<object>(async()=>{
  (await policy.Load()).Require(Employee,channel);
  if(request.Mode is not ("All" or "Mentions" or "Muted"))throw new RequestValidationException("Choose all messages, mentions and replies, or muted.");
  var row=await db.Preferences.SingleOrDefaultAsync(p=>p.EmployeeId==Employee&&p.ChannelId==channel);
  if((row?.Version??0)!=request.Version)throw new RequestConflictException("Notification preferences changed. Refresh and try again.");
  if(row is null){row=new(){EmployeeId=Employee,ChannelId=channel};db.Preferences.Add(row);}else row.Version++;
  row.Mode=request.Mode;return new{row.ChannelId,row.Mode,row.Version};
 });
}
public sealed class ChatNotificationPreferenceRequest
{
 [Required]public string Mode{get;set;}="Mentions";
 [Range(0,int.MaxValue)]public int Version{get;set;}
}
