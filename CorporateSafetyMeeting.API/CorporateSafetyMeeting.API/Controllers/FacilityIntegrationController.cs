using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;
[ApiController,Route("api/facility-integration"),Authorize(Policy="Planner"),ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
public sealed class FacilityIntegrationController(FacilityIntegrationService service):ControllerBase
{
    [HttpGet("options")]public async Task<IActionResult> Options()=>Ok(new ApiResponse<object>{Success=true,Data=await service.Options()});
    [HttpGet("meeting-mapping"),Authorize(Roles="Administrator")]public async Task<IActionResult> Mapping()=>Ok(new ApiResponse<object>{Success=true,Data=await service.MappingPreview()});
    [HttpPost("meeting-mapping"),Authorize(Roles="Administrator"),RequestSizeLimit(131072)]public async Task<IActionResult> Apply(MeetingFacilityMappingRequest request)=>Ok(new ApiResponse<object>{Success=true,Data=await service.ApplyMapping(request)});
}
