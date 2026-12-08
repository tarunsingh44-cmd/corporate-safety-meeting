using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;
[ApiController,Route("api/invitations"),Authorize(Policy="Planner"),Authorize(Policy="Workspace"),RequestSizeLimit(65_536)]
public sealed class MeetingInvitationsController(MeetingInvitationService service, AutomaticReminderService reminders):ControllerBase {
    private OkObjectResult Reply<T>(T data)=>Ok(new ApiResponse<T>{Success=true,Data=data});
    [HttpGet("occurrence/{id:long}")]public async Task<IActionResult> Page(long id)=>Reply(await service.Page(id));
    [HttpPost("occurrence/{id:long}/preview")]public async Task<IActionResult> Preview(long id,InvitationPreviewRequest body)=>Reply(await service.Preview(id,body));
    [HttpPost("occurrence/{id:long}/publish")]public async Task<IActionResult> Publish(long id,PublishInvitationRequest body)=>Reply(await service.Publish(id,body));
    [HttpPost("occurrence/{id:long}/remind")]public async Task<IActionResult> Remind(long id,ReminderRequest body)=>Reply(await service.Remind(id,body));
    [HttpPost("occurrence/{id:long}/automatic-reminders")]public async Task<IActionResult> ScheduleReminder(long id,AutomaticReminderRequest body)=>Reply(await reminders.Save(id,body));
    [HttpPost("occurrence/{id:long}/automatic-reminders/{reminderId:long}/cancel")]public async Task<IActionResult> CancelReminder(long id,long reminderId,CancelAutomaticReminderRequest body)=>Reply(await reminders.Cancel(id,reminderId,body));
}
[ApiController,Route("api/inbox"),Authorize(Policy="Workspace")]
public sealed class MeetingInboxController(MeetingInvitationService service):ControllerBase {
    private IActionResult Reply<T>(T? data)=>data is null?NotFound(new ApiResponse<object>{Success=false,Message="Inbox message not found."}):Ok(new ApiResponse<T>{Success=true,Data=data});
    [HttpGet]public async Task<IActionResult> Inbox([FromQuery,Range(1,long.MaxValue)]long? beforeId)=>Reply(await service.Inbox(beforeId));
    [HttpGet("{id:long}")]public async Task<IActionResult> Message(long id)=>Reply(await service.GetMessage(id));
    [HttpPost("{id:long}/read")]public async Task<IActionResult> Read(long id)=>await service.MarkRead(id)?Ok(new ApiResponse<bool>{Success=true,Data=true}):NotFound(new ApiResponse<object>{Success=false,Message="Inbox message not found."});
    [HttpPost("{id:long}/respond")]public async Task<IActionResult> Respond(long id,InvitationResponseRequest body)=>Reply(await service.Respond(id,body));
}
