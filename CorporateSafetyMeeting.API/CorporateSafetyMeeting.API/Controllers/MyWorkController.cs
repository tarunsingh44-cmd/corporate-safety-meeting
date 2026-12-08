using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers;

// "My action items": every signed-in employee's own assignments and personal notices.
// Starting or completing an item uses the normal MeetingActionItem transition endpoint.
[ApiController, Route("api/my-work"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(4_096)]
public sealed class MyWorkController(MyWorkService work) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Page() => Ok(new ApiResponse<MyWorkPage> { Success = true, Data = await work.PageAsync() });

    [HttpGet("notices")]
    public async Task<IActionResult> Notices([FromQuery, Range(1, long.MaxValue)] long? beforeId) =>
        Ok(new ApiResponse<NoticePage> { Success = true, Data = await work.Notices(beforeId) });

    [HttpGet("counts")]
    public async Task<IActionResult> Counts() => Ok(new ApiResponse<WorkCounts> { Success = true, Data = await work.CountsAsync() });

    [HttpPost("notices/{id:long}/read")]
    public async Task<IActionResult> Read(long id) => Ok(new ApiResponse<int> { Success = true, Data = await work.MarkReadAsync(id) });

    [HttpPost("notices/read-all")]
    public async Task<IActionResult> ReadAll()
    {
        var count = await work.MarkReadAsync(null);
        return Ok(new ApiResponse<int> { Success = true, Data = count, Message = count == 1 ? "1 notice marked as read." : $"{count} notices marked as read." });
    }
}
