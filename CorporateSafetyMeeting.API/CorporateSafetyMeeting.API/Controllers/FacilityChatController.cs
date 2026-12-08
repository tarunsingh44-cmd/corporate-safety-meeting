using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;
[ApiController,Route("api/facility-chat"),Authorize(Policy="Workspace"),RequestSizeLimit(65536)]
[ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
public sealed class FacilityChatController(FacilityChatService service):ControllerBase
{
 private IActionResult Result(object data)=>Ok(new ApiResponse<object>{Success=true,Data=data});
 [HttpGet("retention"),Authorize(Roles="Administrator")]public async Task<IActionResult> Retention()=>Result(await service.RetentionOverview());
 [HttpPut("retention/{id:long}/policy"),Authorize(Roles="Administrator")]public async Task<IActionResult> RetentionPolicy(long id,ChatRetentionPolicyRequest r)=>Result(await service.SaveRetention(id,r));
 [HttpPost("retention/{id:long}/preview"),Authorize(Roles="Administrator")]public async Task<IActionResult> RetentionPreview(long id)=>Result(await service.PreviewRetention(id));
 [HttpPost("retention/{id:long}/apply"),Authorize(Roles="Administrator")]public async Task<IActionResult> RetentionApply(long id,ChatRetentionApplyRequest r)=>Result(await service.ApplyRetention(id,r));
 [HttpGet("retention/{id:long}/history"),Authorize(Roles="Administrator")]public async Task<IActionResult> RetentionHistory(long id)=>Result(await service.RetentionHistory(id));
 [HttpPost("retention/files/retry"),Authorize(Roles="Administrator")]public async Task<IActionResult> RetentionRetry()=>Result(await service.RetryChatFiles());
 [HttpGet("groups")]public async Task<IActionResult> Groups()=>Result(await service.Groups());
 [HttpGet("groups/candidates/{source:long}")]public async Task<IActionResult> GroupCandidates(long source)=>Result(await service.GroupCandidates(source));
 [HttpGet("groups/{id:long}")]public async Task<IActionResult> Group(long id)=>Result(await service.Group(id));
 [HttpPost("groups")]public async Task<IActionResult> CreateGroup(ChatGroupCreateRequest r)=>Result(await service.CreateGroup(r));
 [HttpPost("groups/{id:long}/change")]public async Task<IActionResult> ChangeGroup(long id,ChatGroupChangeRequest r)=>Result(await service.ChangeGroup(id,r));
 [HttpGet("notifications")]public async Task<IActionResult> Notifications([FromQuery]long? after)=>Result(await service.Notifications(after));
 [HttpPut("channels/{id:long}/notification-preference")]public async Task<IActionResult> NotificationPreference(long id,ChatNotificationPreferenceRequest r)=>Result(await service.NotificationPreference(id,r));
 [HttpGet("channels")]public async Task<IActionResult> Channels()=>Result(await service.Channels());
 [HttpGet("channels/{id:long}/messages")]public async Task<IActionResult> Messages(long id,[FromQuery]long? before,[FromQuery]string? q,[FromQuery]long? thread)=>Result(await service.Messages(id,before,q,thread));
 [HttpPost("channels/{id:long}/messages")]public async Task<IActionResult> Send(long id,ChatSendRequest r)=>Result(await service.Send(id,r));
 [HttpGet("channels/{id:long}/audience")]public async Task<IActionResult> Audience(long id)=>Result(await service.Audience(id));
 [HttpPost("channels/{id:long}/read")]public async Task<IActionResult> Read(long id,ChatReadRequest r)=>Result(await service.Read(id,r.Through));
 [HttpPost("channels/{id:long}/direct")]public async Task<IActionResult> Direct(long id,ChatDirectRequest r)=>Result(await service.Direct(id,r.EmployeeId));
 [HttpPut("messages/{id:long}")]public async Task<IActionResult> Edit(long id,ChatEditRequest r)=>Result(await service.Edit(id,r));
 [HttpPost("messages/{id:long}/remove")]public async Task<IActionResult> Remove(long id,ChatReasonRequest r)=>Result(await service.Delete(id,r));
 [HttpPost("messages/{id:long}/pin")]public async Task<IActionResult> Pin(long id,ChatToggleRequest r)=>Result(await service.Pin(id,r));
 [HttpPost("messages/{id:long}/reaction")]public async Task<IActionResult> Reaction(long id,ChatReactionRequest r)=>Result(await service.React(id,r));
 [HttpPost("messages/{id:long}/acknowledge")]public async Task<IActionResult> Acknowledge(long id)=>Result(await service.Acknowledge(id));
 [HttpGet("messages/{id:long}/history")]public async Task<IActionResult> History(long id)=>Result(await service.History(id));
 [HttpGet("notices")]public async Task<IActionResult> Notices()=>Result(await service.Notices());
 [HttpGet("admin"),Authorize(Roles="Administrator")]public async Task<IActionResult> Admin()=>Result(await service.Admin());
 [HttpPost("channels"),Authorize(Roles="Administrator")]public async Task<IActionResult> Create(ChatChannelRequest r)=>Result(await service.SaveChannel(null,r));
 [HttpPut("channels/{id:long}"),Authorize(Roles="Administrator")]public async Task<IActionResult> Update(long id,ChatChannelRequest r)=>Result(await service.SaveChannel(id,r));
 [HttpGet("admin/access"),Authorize(Roles="Administrator")]public async Task<IActionResult> Access([FromQuery]int employee,[FromQuery]long channel)=>Result(await service.Preview(employee,channel));
 [HttpPost("restrictions")]public async Task<IActionResult> Restrict(ChatRestrictionRequest r)=>Result(await service.Restrict(r));
 [HttpPost("restrictions/{id:long}/remove")]public async Task<IActionResult> Unrestrict(long id,ChatReasonRequest r)=>Result(await service.Unrestrict(id,r));
 [HttpPost("messages/{id:long}/report")]public async Task<IActionResult> Report(long id,ChatReasonRequest r)=>Result(await service.Report(id,r));
 [HttpGet("channels/{id:long}/moderation")]public async Task<IActionResult> Moderation(long id)=>Result(await service.Moderation(id));
 [HttpPost("reports/{id:long}/resolve")]public async Task<IActionResult> Resolve(long id,ChatResolveRequest r)=>Result(await service.Resolve(id,r));
 [HttpPost("channels/{id:long}/images"),RequestSizeLimit(11*1024*1024),RequestFormLimits(MultipartBodyLengthLimit=11*1024*1024)]
 public async Task<IActionResult> Upload(long id,IFormFile file)=>Result(await service.Upload(id,file));
 [HttpPost("channels/{id:long}/documents"),RequestSizeLimit(11*1024*1024),RequestFormLimits(MultipartBodyLengthLimit=11*1024*1024)]
 public async Task<IActionResult> UploadDocument(long id,IFormFile file,CancellationToken cancellation)=>Result(await service.UploadDocument(id,file,cancellation));
 [HttpGet("documents/{id:guid}")]public async Task<IActionResult> Document(Guid id){var file=await service.Document(id);Response.Headers["X-Content-Type-Options"]="nosniff";Response.Headers["Content-Security-Policy"]="sandbox";return File(file.Bytes,"application/octet-stream",file.Name);}
 [HttpGet("images/{id:guid}")]public async Task<IActionResult> Image(Guid id){var file=await service.Image(id);return PhysicalFile(file.Path,"image/webp");}
}
