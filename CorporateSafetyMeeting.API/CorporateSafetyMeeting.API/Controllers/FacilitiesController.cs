using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;
[ApiController,Route("api/facilities"),Authorize(Policy="Workspace",Roles="Administrator"),RequestSizeLimit(131072)]
[ResponseCache(NoStore=true,Location=ResponseCacheLocation.None)]
public sealed class FacilitiesController(FacilityService service):ControllerBase
{
 private IActionResult Result(object data)=>Ok(new ApiResponse<object>{Success=true,Data=data});
 [HttpGet]public async Task<IActionResult> Page()=>Result(await service.Page());
 [HttpPost("types")]public async Task<IActionResult> AddType(FacilityTypeRequest r)=>Result(await service.SaveType(null,r));
 [HttpPut("types/{id:long}")]public async Task<IActionResult> Type(long id,FacilityTypeRequest r)=>Result(await service.SaveType(id,r));
 [HttpPost]public async Task<IActionResult> Create(FacilityRequest r)=>Result(await service.SaveFacility(null,r));
 [HttpPut("{id:long}")]public async Task<IActionResult> Update(long id,FacilityRequest r)=>Result(await service.SaveFacility(id,r));
 [HttpGet("{id:long}/impact")]public async Task<IActionResult> Impact(long id)=>Result(await service.Impact(id));
 [HttpPost("{id:long}/status")]public async Task<IActionResult> Status(long id,FacilityStatusRequest r)=>Result(await service.ChangeFacility(id,r));
 [HttpPost("assignments")]public async Task<IActionResult> Assign(AssignmentRequest r)=>Result(await service.Assign(r));
 [HttpPost("assignments/{id:long}/remove")]public async Task<IActionResult> Remove(long id,FacilityVersionRequest r)=>Result(await service.RemoveAssignment(id,r));
 [HttpPost("roles")]public async Task<IActionResult> AddRole(ChatRoleRequest r)=>Result(await service.SaveRole(null,r));
 [HttpPut("roles/{id:long}")]public async Task<IActionResult> Role(long id,ChatRoleRequest r)=>Result(await service.SaveRole(id,r));
 [HttpPost("grants")]public async Task<IActionResult> Grant(GrantRequest r)=>Result(await service.Grant(r));
 [HttpPost("grants/{id:long}/revoke")]public async Task<IActionResult> Revoke(long id,FacilityVersionRequest r)=>Result(await service.RevokeGrant(id,r));
 [HttpGet("mapping")]public async Task<IActionResult> Mapping()=>Result(await service.MappingPreview());
 [HttpPost("mapping")]public async Task<IActionResult> Apply(MappingRequest r)=>Result(await service.ApplyMapping(r));
 [HttpGet("history")]public async Task<IActionResult> History()=>Result(await service.History());
}
