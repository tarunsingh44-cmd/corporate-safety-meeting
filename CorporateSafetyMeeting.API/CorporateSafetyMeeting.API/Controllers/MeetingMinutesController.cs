using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;

[ApiController, Route("api/[controller]"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(524_288)]
public sealed class MeetingMinutesController(IMeetingMinutesService service) : ControllerBase
{
    [HttpGet, Authorize(Policy = "Planner")]
    public async Task<IActionResult> GetAll() => Ok(new ApiResponse<object> { Success = true, Data = await service.GetAllAsync() });
    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetById(long id) => Result(await service.GetByIdAsync(id), "Minutes loaded.");
    [HttpGet("occurrence/{id:long}")]
    public async Task<IActionResult> GetOccurrence(long id) => Ok(new ApiResponse<MeetingMinutesPage> { Success = true, Data = await service.GetOccurrenceAsync(id) });
    [HttpGet("occurrence/{id:long}/history"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> History(long id, [FromQuery, Range(1, long.MaxValue)] long? beforeId) =>
        Ok(new ApiResponse<MinutesHistoryPage> { Success = true, Data = await service.HistoryAsync(id, beforeId) });
    [HttpGet("history/{id:long}"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Revision(long id)
    {
        var revision = await service.RevisionAsync(id);
        return revision is null ? Missing() : Ok(new ApiResponse<MinutesHistoryDetail> { Success = true, Data = revision });
    }
    [HttpPost, Authorize(Policy = "Planner")]
    public async Task<IActionResult> Create(CreateMeetingMinutesRequest request) => Result(await service.CreateAsync(request), "Draft minutes saved. Attendees see minutes only after finalization.");
    [HttpPut("{id:long}"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Update(long id, UpdateMeetingMinutesRequest request) => Result(await service.UpdateAsync(id, request), "Draft minutes updated.");
    [HttpPost("{id:long}/finalize"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> FinalizeMinutes(long id, MinutesVersionRequest request) => Result(await service.FinalizeAsync(id, request), "Minutes approved and finalized. Assigned attendees can now read them.");
    [HttpPost("{id:long}/reopen"), Authorize(Roles = "Administrator")]
    public async Task<IActionResult> Reopen(long id, ReopenMeetingMinutesRequest request) => Result(await service.ReopenAsync(id, request), "Minutes reopened as a draft. Approve and finalize again to share the revised record.");
    [HttpDelete("{id:long}"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Delete(long id)
    {
        await service.RejectDeleteAsync(id); return Missing();
    }
    private NotFoundObjectResult Missing() => NotFound(new ApiResponse<object> { Success = false, Message = "Minutes record not found." });
    private IActionResult Result(MeetingMinutesResponse? value, string message) => value is null ? Missing() :
        Ok(new ApiResponse<MeetingMinutesResponse> { Success = true, Data = value, Message = message });
}
