using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers;

[ApiController, Route("api/AttendanceCorrections/{occurrenceId:long}/{employeeId:int}"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(16384)]
public sealed class AttendanceCorrectionsController(AttendanceCorrectionService service) : ControllerBase
{
    [HttpPut, Authorize(Policy = "Planner")]
    public async Task<IActionResult> Save(long occurrenceId, int employeeId, AttendanceCorrectionRequest request) =>
        Ok(new ApiResponse<object> { Success = true, Data = await service.SaveAsync(occurrenceId, employeeId, request, false), Message = "Reviewed attendance saved. Original records are retained." });
    [HttpPost("withdraw"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Withdraw(long occurrenceId, int employeeId, AttendanceCorrectionRequest request) =>
        Ok(new ApiResponse<object> { Success = true, Data = await service.SaveAsync(occurrenceId, employeeId, request, true), Message = "Reviewed outcome withdrawn. Its history is retained." });
    [HttpGet("history")]
    public async Task<IActionResult> History(long occurrenceId, int employeeId, [FromQuery, Range(1, long.MaxValue)] long? beforeId) =>
        Ok(new ApiResponse<object> { Success = true, Data = await service.HistoryAsync(occurrenceId, employeeId, beforeId) });
}
