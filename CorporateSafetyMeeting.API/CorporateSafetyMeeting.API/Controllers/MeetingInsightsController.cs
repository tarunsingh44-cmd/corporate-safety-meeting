using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;
[ApiController, Route("api/MeetingInsights"), Authorize(Policy = "Planner")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MeetingInsightsController(MeetingInsightsService service) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] DateOnly? from, [FromQuery] DateOnly? to, [FromQuery] string? department, [FromQuery] int? meetingTypeId, [FromQuery] long? facilityId, [FromQuery] bool includeDescendants=true, [FromQuery] bool unassigned=false)
        => Ok(new ApiResponse<object> { Success = true, Data = await service.GetAsync(from, to, department, meetingTypeId, facilityId, includeDescendants, unassigned) });
}
