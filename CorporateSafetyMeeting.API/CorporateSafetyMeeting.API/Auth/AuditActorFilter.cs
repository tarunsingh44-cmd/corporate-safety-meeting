using System.Security.Claims;
using CorporateSafetyMeeting.API.DTOs;
using CorporateSafetyMeeting.API.DTOs.Requests;
using Microsoft.AspNetCore.Mvc.Filters;

namespace CorporateSafetyMeeting.API.Auth;

// Runs before automatic model validation. Client actor values are ignored, including malformed IDs.
// EmployeeId/PresenterEmployeeId are subjects/assignments and deliberately retain their existing validation.
public sealed class AuditActorFilter : IActionFilter, IOrderedFilter
{
    public int Order => -3000;
    public void OnActionExecuting(ActionExecutingContext context)
    {
        if (context.HttpContext.User.Identity?.IsAuthenticated != true) return;
        var actor = int.Parse(context.HttpContext.User.FindFirstValue("employee_id")!);
        var replaced = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var value in context.ActionArguments.Values.ToList())
        {
            switch (value)
            {
                case CreateMeetingSeriesRequest request: request.CreatedBy = actor; replaced.Add("CreatedBy"); break;
                case CreateMeetingOccurrenceRequest request: request.CreatedBy = actor; replaced.Add("CreatedBy"); break;
                case CreateMeetingAgendaRequest request: request.CreatedBy = actor; replaced.Add("CreatedBy"); break;
                case CreateMeetingActionItemRequest request: request.CreatedBy = actor; replaced.Add("CreatedBy"); break;
                case CreateMeetingParticipantRequest request:
                    request.CreatedBy = actor; request.ModifiedBy = actor;
                    replaced.UnionWith(["CreatedBy", "ModifiedBy"]); break;
                case RestoreMeetingParticipantRequest request: request.ModifiedBy = actor; replaced.Add("ModifiedBy"); break;
                case CancelMeetingRequest request: request.CancelledBy = actor; replaced.Add("CancelledBy"); break;
                case CreateMeetingMinutesRequest request:
                    request.PreparedBy = actor;
                    replaced.Add("PreparedBy"); break;
                case CreateMeetingAttendanceRequest request:
                    if (request.ApprovedBy.HasValue) request.ApprovedBy = actor;
                    replaced.Add("ApprovedBy"); break;
            }
        }
        foreach (var key in new[] { "createdBy", "deletedBy" })
            if (context.ActionArguments.ContainsKey(key)) { context.ActionArguments[key] = actor; replaced.Add(key); }
        foreach (var key in context.ModelState.Keys.ToList())
            if (replaced.Contains(key.Split('.').Last())) context.ModelState.Remove(key);
    }
    public void OnActionExecuted(ActionExecutedContext context) { }
}
