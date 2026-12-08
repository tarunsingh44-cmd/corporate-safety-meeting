using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers;

[ApiController, Route("api/employees"), Authorize(Policy = "Workspace", Roles = "Administrator")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(16_384)]
public sealed class EmployeesController(EmployeeService employees) : ControllerBase
{
    [HttpGet] public async Task<IActionResult> List() => Ok(new ApiResponse<List<EmployeeResponse>> { Success = true, Data = await employees.List() });
    [HttpGet("{id:int}")] public async Task<IActionResult> Get(int id) => Result(await employees.Find(id), "Employee loaded.");
    [HttpPost] public async Task<IActionResult> Create(SaveEmployeeRequest request) => Result(await employees.Create(request), "Employee created. Add a login if this person needs to use the application.");
    [HttpPut("{id:int}")] public async Task<IActionResult> Update(int id, UpdateEmployeeRequest request) => Result(await employees.Update(id, request), "Employee details updated.");
    [HttpPost("{id:int}/archive")] public async Task<IActionResult> Archive(int id, ChangeEmployeeStatusRequest request) =>
        Result(await employees.ChangeStatus(id, request, false), "Employee archived. Sign-in is disabled and sessions are revoked. Meeting history is preserved.");
    [HttpPost("{id:int}/restore")] public async Task<IActionResult> Restore(int id, ChangeEmployeeStatusRequest request) =>
        Result(await employees.ChangeStatus(id, request, true), "Employee restored. Use Employee accounts to enable an existing login, or create a new login.");

    private IActionResult Result(EmployeeResponse? employee, string message) => employee is null
        ? NotFound(new ApiResponse<object> { Success = false, Message = "Employee not found." })
        : Ok(new ApiResponse<EmployeeResponse> { Success = true, Data = employee, Message = message });
}
