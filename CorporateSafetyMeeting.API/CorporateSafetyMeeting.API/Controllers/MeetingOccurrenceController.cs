using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;
using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Controllers
{
    [Microsoft.AspNetCore.Authorization.Authorize(Policy = "Workspace")]
    [ApiController]
    [TypeFilter(typeof(ApiValidationFilter))]
    [MeetingScope(MeetingResource.Occurrence)]
    [MeetingScope(MeetingResource.Series, "meetingSeriesId")]
    [Route("api/[controller]")]
    public class MeetingOccurrenceController : ControllerBase
    {
        private readonly IMeetingOccurrenceService _meetingOccurrenceService;

        public MeetingOccurrenceController(IMeetingOccurrenceService meetingOccurrenceService)
        {
            _meetingOccurrenceService = meetingOccurrenceService;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll()
        {
            var result = await _meetingOccurrenceService.GetAllAsync();

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Occurrences fetched successfully.",
                Data = result
            });
        }

        // Overview list: one page with counts per view, so the page stays fast however many meetings exist.
        [HttpGet("overview")]
        public async Task<IActionResult> Overview([FromQuery] MeetingOverviewQuery query) => Ok(new ApiResponse<object>
        {
            Success = true, Message = "Meetings fetched successfully.", Data = await _meetingOccurrenceService.OverviewAsync(query)
        });

        [HttpGet("{id:long}"), MeetingScope(MeetingResource.Occurrence, operation: "read")]
        public async Task<IActionResult> GetById(long id)
        {
            var result = await _meetingOccurrenceService.GetByIdAsync(id);

            if (result == null)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Occurrence not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Occurrence fetched successfully.",
                Data = result
            });
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateMeetingOccurrenceRequest request)
        {
            var result = await _meetingOccurrenceService.CreateAsync(request);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Occurrence created successfully.",
                Data = result
            });
        }

        [HttpPut("{id:long}")]
        public async Task<IActionResult> Update(long id, CreateMeetingOccurrenceRequest request)
        {
            var updated = await _meetingOccurrenceService.UpdateAsync(id, request);

            if (!updated)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Occurrence not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Occurrence updated successfully."
            });
        }

        [HttpDelete("{id:long}")]
        public async Task<IActionResult> Delete(long id)
        {
            var deleted = await _meetingOccurrenceService.DeleteAsync(id);

            if (!deleted)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Occurrence not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Occurrence deleted successfully."
            });
        }

        [HttpPost("generate/{meetingSeriesId:long}")]
        public async Task<IActionResult> GenerateOccurrences(
            [Range(typeof(long), "1", "9223372036854775807")] long meetingSeriesId,
            [FromQuery, Range(typeof(long), "1", "9223372036854775807")] long? meetingScheduleId = null)
        {
            var count = await _meetingOccurrenceService
                .GenerateOccurrencesAsync(meetingSeriesId, Actor, meetingScheduleId);

            return Ok(new ApiResponse<int>
            {
                Success = true,
                Message = $"{count} occurrences generated successfully.",
                Data = count
            });
        }


        private int Actor => int.Parse(User.FindFirst("employee_id")!.Value);

        [HttpGet("{id:long}/history"), MeetingScope(MeetingResource.Occurrence, operation: "read")]
        public async Task<IActionResult> History(long id)
        {
            var result = await _meetingOccurrenceService.GetHistoryAsync(id);
            return result is null ? Missing() : Ok(new ApiResponse<object> { Success = true, Data = result });
        }

        [HttpPost("StartMeeting")]
        public async Task<IActionResult> StartMeeting(StartMeetingRequest request) =>
            Result(await _meetingOccurrenceService.StartMeetingAsync(request, Actor), "Meeting started successfully.");

        [HttpPost("EndMeeting")]
        public async Task<IActionResult> EndMeeting(EndMeetingRequest request) =>
            Result(await _meetingOccurrenceService.EndMeetingAsync(request, Actor), "Meeting ended successfully.");

        [HttpPost("CancelMeeting")]
        public async Task<IActionResult> CancelMeeting(CancelMeetingRequest request) =>
            Result(await _meetingOccurrenceService.CancelMeetingAsync(request, Actor), "Meeting cancelled. History has been preserved.");

        [HttpPost("RescheduleMeeting")]
        public async Task<IActionResult> RescheduleMeeting(RescheduleMeetingRequest request) =>
            Result(await _meetingOccurrenceService.RescheduleMeetingAsync(request, Actor), "Meeting rescheduled successfully.");

        private IActionResult Result(bool found, string message) => found
            ? Ok(new ApiResponse<object> { Success = true, Message = message }) : Missing();
        private NotFoundObjectResult Missing() => NotFound(new ApiResponse<object> { Success = false, Message = "Meeting occurrence not found." });
    }
}
