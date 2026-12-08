using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers;

[Microsoft.AspNetCore.Authorization.Authorize(Policy = "Planner")]
    [ApiController]
[Route("api/[controller]")]
public sealed class MeetingLookupController(IMeetingLookupService service) : ControllerBase
{
    [HttpGet("participant-roles")]
    public async Task<IActionResult> GetParticipantRoles() => Ok(new ApiResponse<List<NamedMeetingLookupResponse>>
    {
        Success = true, Data = await service.GetParticipantRolesAsync()
    });

    [HttpGet("invitation-statuses")]
    public async Task<IActionResult> GetInvitationStatuses() => Ok(new ApiResponse<List<NamedMeetingLookupResponse>>
    {
        Success = true, Data = await service.GetInvitationStatusesAsync()
    });

    [HttpGet("attendance-statuses")]
    public async Task<IActionResult> GetAttendanceStatuses() => Ok(new ApiResponse<List<NamedMeetingLookupResponse>>
    {
        Success = true, Data = await service.GetAttendanceStatusesAsync()
    });

    [HttpGet("recurrence-frequencies")]
    public async Task<IActionResult> GetRecurrenceFrequencies() => Ok(new ApiResponse<List<RecurrenceFrequencyLookupResponse>>
    {
        Success = true, Message = "Recurrence frequencies fetched successfully.",
        Data = await service.GetRecurrenceFrequenciesAsync()
    });

    [HttpGet("employees")]
    public async Task<IActionResult> GetEmployees([FromQuery]long? facilityId,[FromQuery]bool includeDescendants=true) => Ok(new ApiResponse<List<EmployeeLookupResponse>>
    {
        Success = true, Message = "Employees fetched successfully.",
        Data = await service.GetEmployeesAsync(facilityId,includeDescendants)
    });
}
