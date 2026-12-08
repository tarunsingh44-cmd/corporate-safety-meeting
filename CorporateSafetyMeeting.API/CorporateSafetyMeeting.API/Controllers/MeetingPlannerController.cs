using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers;

// One-page meeting planning and adding several participants at once (administrators and organizers).
[ApiController, Route("api/planner"), Authorize(Policy = "Planner")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(65_536)]
public sealed class MeetingPlannerController(MeetingPlannerService planner) : ControllerBase
{
    [HttpPost("meetings")]
    public async Task<IActionResult> Plan(PlanMeetingRequest request)
    {
        var result = await planner.CreateAsync(request);
        var meetings = result.MeetingCount == 1 ? $"Meeting {result.First.MeetingCode} is scheduled" : $"{result.MeetingCount} meetings are scheduled";
        return Ok(new ApiResponse<PlanMeetingResponse>
        {
            Success = true, Data = result,
            Message = $"{meetings} with {result.ParticipantCount} participant{(result.ParticipantCount == 1 ? "" : "s")}. Invitations have not been sent yet."
        });
    }

    [HttpGet("series/{id:long}/people")]
    public async Task<IActionResult> SeriesPeople(long id) => await planner.SeriesPeopleAsync(id) is { } page
        ? Ok(new ApiResponse<SeriesPeoplePage> { Success = true, Data = page })
        : NotFound(new ApiResponse<object> { Success = false, Message = "Meeting series not found." });

    [HttpPost("series/{id:long}/people")]
    public async Task<IActionResult> AddSeriesPeople(long id, AddPeopleRequest request)
    {
        if (await planner.AddSeriesPeopleAsync(id, request) is not { } result)
            return NotFound(new ApiResponse<object> { Success = false, Message = "Meeting series not found." });
        var message = result.AddedToList == 0 ? "Everyone chosen was already on the default list." : $"{Plural(result.AddedToList, "person", "people")} added to the default list. New meetings in this series will include them.";
        if (request.ApplyToUpcoming)
            message += result.MeetingsUpdated == 0 ? " The upcoming meetings already included everyone." : $" Added to {Plural(result.MeetingsUpdated, "upcoming meeting")}. Invitations have not been sent.";
        return Ok(new ApiResponse<AddPeopleResult> { Success = true, Data = result, Message = message });
    }

    [HttpDelete("series/{id:long}/people/{employeeId:int}")]
    public async Task<IActionResult> RemoveSeriesPerson(long id, int employeeId) => await planner.RemoveSeriesPersonAsync(id, employeeId) switch
    {
        null => NotFound(new ApiResponse<object> { Success = false, Message = "Meeting series not found." }),
        false => NotFound(new ApiResponse<object> { Success = false, Message = "This person is not on the default list. Refresh and retry." }),
        true => Ok(new ApiResponse<bool> { Success = true, Data = true, Message = "Removed from the default list. Meetings that already exist keep this person." })
    };

    [HttpPost("meetings/{id:long}/people")]
    public async Task<IActionResult> AddMeetingPeople(long id, AddPeopleRequest request)
    {
        if (await planner.AddMeetingPeopleAsync(id, request) is not { } result)
            return NotFound(new ApiResponse<object> { Success = false, Message = "Meeting not found." });
        var parts = new List<string>();
        if (result.Added > 0) parts.Add($"{Plural(result.Added, "participant")} added");
        if (result.Restored > 0) parts.Add($"{Plural(result.Restored, "removed participant")} restored");
        if (result.AlreadyListed > 0) parts.Add($"{Plural(result.AlreadyListed, "person", "people")} already on the list");
        var message = string.Join(", ", parts) + ".";
        if (result.Added + result.Restored > 0) message += " No invitation has been sent.";
        return Ok(new ApiResponse<AddPeopleResult> { Success = true, Data = result, Message = char.ToUpperInvariant(message[0]) + message[1..] });
    }

    private static string Plural(int count, string one, string? many = null) => $"{count} {(count == 1 ? one : many ?? one + "s")}";
}
