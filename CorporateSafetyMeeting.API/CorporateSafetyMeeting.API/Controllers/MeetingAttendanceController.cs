using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Services.Interfaces;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers
{
    [ApiController]
    [TypeFilter(typeof(ApiValidationFilter))]
    [Route("api/[controller]")]
    // Apart from Review, these are the original direct-table endpoints. The web app records attendance through the meeting
    // room, roll call (RollCallController) and attendance corrections; these remain for administrators and support.
    public class MeetingAttendanceController : ControllerBase
    {
        private readonly IMeetingAttendanceService _meetingAttendanceService;
        private readonly MeetingAttendanceReviewService _review;

        public MeetingAttendanceController(IMeetingAttendanceService meetingAttendanceService, MeetingAttendanceReviewService review)
        {
            _meetingAttendanceService = meetingAttendanceService;
            _review = review;
        }

        [Authorize(Policy = "Workspace")]
        [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
        [HttpGet("review/{meetingOccurrenceId:long}")]
        public async Task<IActionResult> Review(long meetingOccurrenceId) => Ok(new ApiResponse<object>
        {
            Success = true, Data = await _review.GetAsync(meetingOccurrenceId)
        });

        [HttpGet, Authorize(Policy = "Administrator")]
        public async Task<IActionResult> GetAll()
        {
            var result = await _meetingAttendanceService.GetAllAsync();

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Attendance fetched successfully.",
                Data = result
            });
        }

        [HttpGet("{id:long}"), Authorize(Policy = "Administrator")]
        public async Task<IActionResult> GetById(long id)
        {
            var result = await _meetingAttendanceService.GetByIdAsync(id);

            if (result == null)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Attendance not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Attendance fetched successfully.",
                Data = result
            });
        }

        [HttpPost, Authorize(Policy = "Administrator")]
        public async Task<IActionResult> Create(CreateMeetingAttendanceRequest request)
        {
            var result = await _meetingAttendanceService.CreateAsync(request);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Attendance created successfully.",
                Data = result
            });
        }

        [HttpPut("{id:long}"), Authorize(Policy = "Administrator")]
        public async Task<IActionResult> Update(long id, CreateMeetingAttendanceRequest request)
        {
            var updated = await _meetingAttendanceService.UpdateAsync(id, request);

            if (!updated)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Attendance not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Attendance updated successfully."
            });
        }

        [HttpDelete("{id:long}"), Authorize(Policy = "Administrator")]
        public async Task<IActionResult> Delete(long id)
        {
            var deleted = await _meetingAttendanceService.DeleteAsync(id);

            if (!deleted)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Attendance not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Attendance deleted successfully."
            });
        }

        [HttpPost("mark"), Authorize(Policy = "Administrator")]
        public async Task<IActionResult> MarkAttendance(MarkAttendanceRequest request)
        {
            var result = await _meetingAttendanceService.MarkAttendanceAsync(request);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Attendance marked successfully.",
                Data = result
            });
        }

        [HttpPost("leave"), Authorize(Policy = "Administrator")]
        public async Task<IActionResult> LeaveMeeting(long meetingOccurrenceId, int employeeId)
        {
            var result = await _meetingAttendanceService
                .LeaveMeetingAsync(meetingOccurrenceId, employeeId);

            if (!result)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Attendance record not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Leave time updated successfully."
            });
        }

        [HttpGet("occurrence/{meetingOccurrenceId:long}"), Authorize(Policy = "Administrator")]
        public async Task<IActionResult> GetByOccurrence(long meetingOccurrenceId)
        {
            var result = await _meetingAttendanceService
                .GetByOccurrenceAsync(meetingOccurrenceId);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Attendance fetched successfully.",
                Data = result
            });
        }

        [HttpGet("summary/{meetingOccurrenceId:long}"), Authorize(Policy = "Administrator")]
        public async Task<IActionResult> GetSummary(long meetingOccurrenceId)
        {
            var result = await _meetingAttendanceService
                .GetAttendanceSummaryAsync(meetingOccurrenceId);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Attendance summary fetched successfully.",
                Data = result
            });
        }
    }
}
