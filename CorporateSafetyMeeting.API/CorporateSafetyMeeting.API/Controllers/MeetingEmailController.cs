using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;
[ApiController, Route("api/MeetingEmail/{id:long}"), Authorize(Policy = "Planner")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MeetingEmailController(MeetingEmailService service) : ControllerBase
{
    [HttpGet] public async Task<IActionResult> Page(long id) => Ok(new ApiResponse<object> { Success = true, Data = await service.Page(id) });
    [HttpGet("{deliveryId:long}")] public async Task<IActionResult> Preview(long id, long deliveryId) => Ok(new ApiResponse<object> { Success = true, Data = await service.Preview(id, deliveryId) });
    [HttpPost("{deliveryId:long}/retry")] public async Task<IActionResult> Retry(long id, long deliveryId)
    { await service.Retry(id, deliveryId); return Ok(new ApiResponse<bool> { Success = true, Data = true }); }
}
