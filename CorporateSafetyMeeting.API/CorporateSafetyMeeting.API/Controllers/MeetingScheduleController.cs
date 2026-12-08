using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers
{
    [Microsoft.AspNetCore.Authorization.Authorize(Policy = "Planner")]
    [ApiController]
    [TypeFilter(typeof(ApiValidationFilter))]
    [MeetingScope(MeetingResource.Schedule)]
    [Route("api/[controller]")]
    public class MeetingScheduleController : ControllerBase
    {
        private readonly IMeetingScheduleService _meetingScheduleService;

        public MeetingScheduleController(IMeetingScheduleService meetingScheduleService)
        {
            _meetingScheduleService = meetingScheduleService;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] bool includeInactive = false)
        {
            var result = await _meetingScheduleService.GetAllAsync(includeInactive);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Schedules fetched successfully.",
                Data = result
            });
        }

        [HttpGet("{id:long}")]
        public async Task<IActionResult> GetById(long id)
        {
            var result = await _meetingScheduleService.GetByIdAsync(id);

            if (result == null)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Schedule not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Schedule fetched successfully.",
                Data = result
            });
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateMeetingScheduleRequest request)
        {
            var result = await _meetingScheduleService.CreateAsync(request);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Schedule created successfully.",
                Data = result
            });
        }

        [HttpPut("{id:long}")]
        public async Task<IActionResult> Update(long id, CreateMeetingScheduleRequest request)
        {
            var moved = await _meetingScheduleService.UpdateAsync(id, request);

            if (moved is null)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Schedule not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = moved > 0
                    ? $"Meeting Schedule updated. {moved} upcoming meeting{(moved == 1 ? "" : "s")} moved to the new time and participants were notified."
                    : "Meeting Schedule updated successfully.",
                Data = new { movedMeetings = moved }
            });
        }

        // Deactivated items stay listed with ?includeInactive=true and can be restored here.
        [HttpPost("{id:long}/restore")]
        public async Task<IActionResult> Restore(long id) => await _meetingScheduleService.RestoreAsync(id) switch
        {
            null => NotFound(new ApiResponse<object> { Success = false, Message = "Schedule not found." }),
            false => Conflict(new ApiResponse<object> { Success = false, Message = "This schedule is already active. Refresh the list." }),
            true => Ok(new ApiResponse<object> { Success = true, Message = "Schedule restored." })
        };

        [HttpDelete("{id:long}")]
        public async Task<IActionResult> Delete(long id)
        {
            var deleted = await _meetingScheduleService.DeleteAsync(id);

            if (!deleted)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Schedule not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Schedule deleted successfully."
            });
        }
    }
}
