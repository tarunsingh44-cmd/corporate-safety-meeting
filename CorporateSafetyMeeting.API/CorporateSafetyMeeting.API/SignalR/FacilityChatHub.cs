using System.Collections.Concurrent;
using System.Security.Claims;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.SignalR;

public sealed class FacilityChatConnections { public ConcurrentDictionary<string,ChatConnection> Items {get;}=new(); }
[Authorize(Policy="Workspace")]
public sealed class FacilityChatHub(FacilityChatAccess access,FacilityChatConnections connections):Hub
{
 public override async Task OnConnectedAsync(){
  if(!Guid.TryParse(Context.User?.FindFirstValue("session"),out var session)||await access.SessionEmployee(session) is not int employee){Context.Abort();return;}
  if(connections.Items.Values.Count(c=>c.Employee==employee)>=10){Context.Abort();return;}
  connections.Items[Context.ConnectionId]=new(session,employee,Context.Abort);await base.OnConnectedAsync();
 }
 private ChatConnection Connection() => connections.Items.TryGetValue(Context.ConnectionId, out var connection)
  ? connection : throw new HubException("Reconnect to chat.");
 private async Task<ChatAccessSnapshot> Policy(ChatConnection connection)
 {
  if(await access.SessionEmployee(connection.Session)!=connection.Employee){
   connection.Clear();connection.Abort();throw new HubException("Sign in again to use chat.");
  }
  return await access.Load();
 }
 public async Task ViewChannel(long? channelId)
 {
  var connection=Connection();
  if(channelId is null){connection.Clear();return;}
  connection.LimitActivity();
  if(channelId<=0)throw new HubException("This chat is unavailable.");
  var policy=await Policy(connection);
  try{policy.Require(connection.Employee,channelId.Value);}
  catch(CorporateSafetyMeeting.API.Auth.MeetingAccessException){connection.Clear();throw new HubException("This chat is unavailable.");}
  connection.View(channelId.Value);
 }
 public async Task SetTyping(long channelId,bool active)
 {
  var connection=Connection();
  if(!active){connection.Type(channelId,false);return;}
  connection.LimitActivity();
  if(connection.Current()?.ChannelId!=channelId)throw new HubException("Open this chat before updating activity.");
  var policy=await Policy(connection);
  CorporateSafetyMeeting.API.Models.FacilityChatChannel channel;
  try{channel=policy.Require(connection.Employee,channelId);}
  catch(CorporateSafetyMeeting.API.Auth.MeetingAccessException){connection.Clear();throw new HubException("This chat is unavailable.");}
  if(!FacilityChatActivity.CanType(policy.Rights(connection.Employee,channel),channel)){
   connection.Type(channelId,false);throw new HubException("Your chat role does not allow typing here.");
  }
  if(!connection.Type(channelId,true))throw new HubException("Open this chat before updating activity.");
 }
 public override Task OnDisconnectedAsync(Exception? exception){connections.Items.TryRemove(Context.ConnectionId,out _);return base.OnDisconnectedAsync(exception);}
}
// Events contain identifiers only. Message bodies are always fetched through current REST authorization.
public sealed class FacilityChatWorker(IServiceScopeFactory scopes,FacilityChatConnections connections,IHubContext<FacilityChatHub> hub,ILogger<FacilityChatWorker> logger):BackgroundService
{
 protected override async Task ExecuteAsync(CancellationToken token){
  var cleanup=DateTime.MinValue;
  var fileCleanup=DateTime.MinValue;
  using var timer=new PeriodicTimer(TimeSpan.FromSeconds(2));
  while(await timer.WaitForNextTickAsync(token)){
   try{
    using var scope=scopes.CreateScope();var db=scope.ServiceProvider.GetRequiredService<FacilityDbContext>();var access=scope.ServiceProvider.GetRequiredService<FacilityChatAccess>();
    var events=await db.Events.Where(e=>e.ProcessedOn==null).OrderBy(e=>e.Id).Take(200).ToListAsync(token);
    // Include the committed policy version, even when rapid changes return to the same rights.
    // A browser may have observed an intermediate restriction between worker cycles.
    var version=await db.State.AsNoTracking().Select(s=>s.Version).SingleAsync(token);
    var snapshot=await access.Load();
    var valid=new List<KeyValuePair<string,ChatConnection>>();
    foreach(var pair in connections.Items.ToArray()){
     var c=pair.Value;
     if(await access.SessionEmployee(c.Session)!=c.Employee){c.Abort();connections.Items.TryRemove(pair.Key,out _);continue;}
     valid.Add(pair);
     var allowed=snapshot.Channels.Select(ch=>new{Channel=ch,Rights=snapshot.Rights(c.Employee,ch)}).Where(x=>x.Rights.Can("read")).OrderBy(x=>x.Channel.Id).ToList();
     var fingerprint=version+":"+string.Join(";",allowed.Select(x=>$"{x.Channel.Id}:{x.Channel.Version}:{snapshot.Path(x.Channel.FacilityId)}:{string.Join(',',x.Rights.Permissions.Order())}"));
     if(c.Fingerprint!=fingerprint){c.ActivityFingerprint="";await hub.Clients.Client(pair.Key).SendAsync("AccessChanged",cancellationToken:token);c.Fingerprint=fingerprint;}
     var changed=events.Select(e=>e.ChannelId).Distinct().Where(id=>allowed.Any(x=>x.Channel.Id==id)).ToArray();
     if(changed.Length>0)await hub.Clients.Client(pair.Key).SendAsync("ChatChanged",changed,token);
    }
    await FacilityChatActivity.Publish(valid,snapshot,hub,token);
    foreach(var e in events)e.ProcessedOn=DateTime.UtcNow;await db.SaveChangesAsync(token);
    if(fileCleanup<DateTime.UtcNow.AddSeconds(-30)){
     await scope.ServiceProvider.GetRequiredService<FacilityChatService>().DrainChatFiles();fileCleanup=DateTime.UtcNow;
    }
    if(cleanup<DateTime.UtcNow.AddHours(-1)){
     await scope.ServiceProvider.GetRequiredService<FacilityChatService>().CleanupImages();
     await db.Events.Where(e=>e.ProcessedOn<DateTime.UtcNow.AddDays(-1)).ExecuteDeleteAsync(token);cleanup=DateTime.UtcNow;
    }
   }catch(OperationCanceledException)when(token.IsCancellationRequested){return;}
   catch(Exception e){logger.LogError(e,"Facility chat update cycle failed; pending events will be retried.");}
  }
 }
}
