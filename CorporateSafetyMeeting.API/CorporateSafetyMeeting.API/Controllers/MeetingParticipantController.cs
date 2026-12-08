using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;
using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Controllers;

[Microsoft.AspNetCore.Authorization.Authorize(Policy = "Planner")]
    [ApiController]
[TypeFilter(typeof(ApiValidationFilter))]
[MeetingScope(MeetingResource.Participant)]
[MeetingScope(MeetingResource.Occurrence, "meetingOccurrenceId")]
[Route("api/[controller]")]
public sealed class MeetingParticipantController(IMeetingParticipantService service) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetAll() => Ok(new ApiResponse<object>
    {
        Success = true, Data = await service.GetAllAsync()
    });

    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetById(long id)
    {
        var result = await service.GetByIdAsync(id);
        return result is null ? Missing() : Ok(new ApiResponse<object> { Success = true, Data = result });
    }

    [HttpGet("occurrence/{meetingOccurrenceId:long}")]
    public async Task<IActionResult> GetByOccurrence(
        [Range(typeof(long), "1", "9223372036854775807")] long meetingOccurrenceId, [FromQuery] bool includeRemoved = false) =>
        Ok(new ApiResponse<object> { Success = true, Data = await service.GetByOccurrenceIdAsync(meetingOccurrenceId, includeRemoved) });

    [HttpPost]
    public async Task<IActionResult> Create(CreateMeetingParticipantRequest request) => Ok(new ApiResponse<object>
    {
        Success = true, Message = "Participant added successfully.", Data = await service.CreateAsync(request)
    });

    [HttpPut("{id:long}")]
    public async Task<IActionResult> Update(long id, CreateMeetingParticipantRequest request) =>
        await service.UpdateAsync(id, request)
            ? Ok(new ApiResponse<object> { Success = true, Message = "Participant updated successfully." }) : Missing();

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id) =>
        await service.DeleteAsync(id, int.Parse(User.FindFirst("employee_id")!.Value))
            ? Ok(new ApiResponse<object> { Success = true, Message = "Participant removed. The record can be restored." }) : Missing();

    [HttpPost("{id:long}/restore")]
    public async Task<IActionResult> Restore(long id, RestoreMeetingParticipantRequest request)
    {
        var result = await service.RestoreAsync(id, request.ModifiedBy);
        return result is null ? Missing() : Ok(new ApiResponse<object>
        {
            Success = true, Message = "Participant restored with their original record and attendance.", Data = result
        });
    }

    private NotFoundObjectResult Missing() => NotFound(new ApiResponse<object>
    {
        Success = false, Message = "Meeting participant not found."
    });
}
