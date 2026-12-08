using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers;

// Attendance for many people at once. A roll call during the meeting is open to its hosts and organizer;
// reviewing many outcomes after the meeting is for the organizer and administrators (as for one person).
[ApiController, Route("api/attendance/{occurrenceId:long}"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(262_144)]
public sealed class RollCallController(RollCallService service) : ControllerBase
{
    [HttpPost("roll-call")]
    public async Task<IActionResult> RollCall(long occurrenceId, RollCallRequest request)
    {
        var result = await service.TakeAsync(occurrenceId, request);
        var parts = new List<string> { result.Marked == 1 ? "1 person recorded" : $"{result.Marked} people recorded" };
        if (result.JoinedOnline > 0) parts.Add($"{result.JoinedOnline} joined online and {(result.JoinedOnline == 1 ? "is" : "are")} tracked by the room");
        if (result.AlreadyClosed > 0) parts.Add($"{result.AlreadyClosed} already left and {(result.AlreadyClosed == 1 ? "was" : "were")} not changed");
        if (result.NeedsReview > 0) parts.Add($"{result.NeedsReview} with duplicate records need an administrator's review");
        return Ok(new ApiResponse<RollCallResult> { Success = true, Data = result, Message = string.Join("; ", parts) + ". Present and late times run until the meeting ends." });
    }

    [HttpPut("review-many"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> ReviewMany(long occurrenceId, ReviewManyRequest request)
    {
        var count = await service.ReviewManyAsync(occurrenceId, request);
        return Ok(new ApiResponse<int> { Success = true, Data = count, Message = $"Reviewed attendance saved for {(count == 1 ? "1 person" : count + " people")}. Original records are retained." });
    }
}
