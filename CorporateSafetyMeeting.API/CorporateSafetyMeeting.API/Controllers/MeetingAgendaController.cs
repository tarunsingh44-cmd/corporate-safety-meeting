using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.Controllers;

[ApiController, Route("api/[controller]"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(131_072)]
public sealed class MeetingAgendaController(IMeetingAgendaService service) : ControllerBase
{
    [HttpGet, Authorize(Policy = "Planner")]
    public async Task<IActionResult> GetAll() => Ok(new ApiResponse<object> { Success = true, Data = await service.GetAllAsync() });
    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetById(long id) => Result(await service.GetByIdAsync(id), "Agenda item loaded.");
    [HttpGet("occurrence/{id:long}")]
    public async Task<IActionResult> GetOccurrence(long id) => Ok(new ApiResponse<MeetingAgendaPage> { Success = true, Data = await service.GetOccurrenceAsync(id) });
    [HttpPost, Authorize(Policy = "Planner")]
    public async Task<IActionResult> Create(CreateMeetingAgendaRequest request) => Result(await service.CreateAsync(request), "Agenda item added.");
    [HttpPut("{id:long}"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Update(long id, UpdateMeetingAgendaRequest request) => Result(await service.UpdateAsync(id, request), "Agenda item updated.");
    [HttpDelete("{id:long}"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Remove(long id, [FromBody] RemoveMeetingAgendaRequest request) => Result(await service.RemoveAsync(id, request), "Agenda item removed. Its history is preserved.");
    [HttpPost("{id:long}/restore"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Restore(long id, AgendaVersionRequest request) => Result(await service.RestoreAsync(id, request), "Agenda item restored.");
    [HttpPost("{id:long}/progress")]
    public async Task<IActionResult> Progress(long id, AgendaProgressRequest request) => Result(await service.ProgressAsync(id, request), "Discussion progress recorded.");
    [HttpGet("{id:long}/progress-history")]
    public async Task<IActionResult> ProgressHistory(long id, [FromQuery, Range(1,long.MaxValue)] long? beforeId) =>
        Ok(new ApiResponse<AgendaProgressHistoryPage> { Success = true, Data = await service.ProgressHistoryAsync(id, beforeId) });
    [HttpPost("occurrence/{id:long}/reorder"), Authorize(Policy = "Planner")]
    public async Task<IActionResult> Reorder(long id, ReorderMeetingAgendaRequest request)
    {
        await service.ReorderAsync(id, request);
        return Ok(new ApiResponse<object> { Success = true, Message = "Agenda order updated." });
    }
    private IActionResult Result(MeetingAgendaResponse? value, string message) => value is null
        ? NotFound(new ApiResponse<object> { Success = false, Message = "Agenda item not found." })
        : Ok(new ApiResponse<MeetingAgendaResponse> { Success = true, Data = value, Message = message });
}
