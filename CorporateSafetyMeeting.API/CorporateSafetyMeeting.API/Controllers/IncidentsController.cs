using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers;

// Every signed-in employee can report an incident and see reports they filed or are named in. Administrators manage
// every report; organizers manage reports of their own facilities (status, corrections, review meetings).
// Who may do what to a particular report is decided in IncidentService, after the report row is locked.
[ApiController, Route("api/incidents"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None), RequestSizeLimit(32_768)]
public sealed class IncidentsController(IncidentService incidents) : ControllerBase
{
    [HttpGet("options")]
    public async Task<IActionResult> Options() => Ok(new ApiResponse<IncidentOptionsResponse> { Success = true, Data = await incidents.Options() });

    [HttpGet]
    public async Task<IActionResult> List() => Ok(new ApiResponse<List<IncidentResponse>> { Success = true, Data = await incidents.List() });

    [HttpGet("{id:long}")]
    public async Task<IActionResult> Get(long id) => await incidents.Find(id) is { } incident
        ? Ok(new ApiResponse<IncidentResponse> { Success = true, Data = incident })
        : NotFound(new ApiResponse<object> { Success = false, Message = "Incident not found." });

    [HttpPost]
    public async Task<IActionResult> Create(CreateIncidentRequest request) => Ok(new ApiResponse<IncidentResponse>
    {
        Success = true, Data = await incidents.Create(request),
        Message = "Incident submitted. Safety administrators can now review it and arrange a meeting."
    });

    [HttpPut("{id:long}")]
    public async Task<IActionResult> Update(long id, UpdateIncidentRequest request) => await incidents.Update(id, request) is { } incident
        ? Ok(new ApiResponse<IncidentResponse> { Success = true, Data = incident, Message = $"{incident.IncidentNumber} updated." })
        : NotFound(new ApiResponse<object> { Success = false, Message = "Incident not found." });

    [HttpPost("{id:long}/status"), Authorize(Roles = "Administrator,Organizer")]
    public async Task<IActionResult> ChangeStatus(long id, ChangeIncidentStatusRequest request) => await incidents.ChangeStatus(id, request) is { } incident
        ? Ok(new ApiResponse<IncidentResponse>
        {
            Success = true, Data = incident,
            Message = incident.Status switch
            {
                "Closed" => $"{incident.IncidentNumber} closed. The outcome is recorded in its history.",
                "Under review" => $"{incident.IncidentNumber} is under review.",
                _ => $"{incident.IncidentNumber} reopened."
            }
        })
        : NotFound(new ApiResponse<object> { Success = false, Message = "Incident not found." });

    [HttpPost("{id:long}/meeting"), Authorize(Roles = "Administrator,Organizer")]
    public async Task<IActionResult> CreateMeeting(long id, CreateIncidentMeetingRequest request) => await incidents.CreateMeeting(id, request) is { } meeting
        ? Ok(new ApiResponse<IncidentMeetingResponse>
        {
            Success = true, Data = meeting,
            Message = $"Review meeting {meeting.MeetingCode} scheduled with {meeting.ParticipantCount} participant{(meeting.ParticipantCount == 1 ? "" : "s")}. Invitations have not been sent yet."
        })
        : NotFound(new ApiResponse<object> { Success = false, Message = "Incident not found." });
}
