using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;

[ApiController, Route("api/[controller]"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(131_072)]
public sealed class MeetingActionItemController(IMeetingActionItemService service) : ControllerBase
{
    private IActionResult Reply<T>(T value, string message = "") => value is null
        ? NotFound(new ApiResponse<object> { Success = false, Message = "Action item not found." })
        : Ok(new ApiResponse<T> { Success = true, Data = value, Message = message });
    [HttpGet("occurrence/{id:long}")]
    public async Task<IActionResult> Page(long id) => Reply(await service.GetOccurrenceAsync(id));
    [HttpGet("{id:long}")]
    public async Task<IActionResult> Item(long id) => Reply(await service.GetByIdAsync(id));
    [HttpPost, Authorize(Policy = "Planner")]
    public async Task<IActionResult> Create(CreateMeetingActionItemRequest request) => Reply(await service.CreateAsync(request), "Action item assigned.");
    [HttpPut("{id:long}"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Update(long id, UpdateMeetingActionItemRequest request) => Reply(await service.UpdateAsync(id, request), "Action item updated.");
    [HttpPost("{id:long}/transition")]
    public async Task<IActionResult> Transition(long id, TransitionActionItemRequest request) => Reply(await service.TransitionAsync(id, request), "Action status updated.");
    [HttpGet("{id:long}/history"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> History(long id, [FromQuery, Range(1, long.MaxValue)] long? beforeId) => Reply(await service.HistoryAsync(id, beforeId));
}
