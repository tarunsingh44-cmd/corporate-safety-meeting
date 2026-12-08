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
    [MeetingScope(MeetingResource.Recurrence)]
    [Route("api/[controller]")]
    public class MeetingRecurrenceController : ControllerBase
    {
        private readonly IMeetingRecurrenceService _meetingRecurrenceService;

        public MeetingRecurrenceController(IMeetingRecurrenceService meetingRecurrenceService)
        {
            _meetingRecurrenceService = meetingRecurrenceService;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll()
        {
            var result = await _meetingRecurrenceService.GetAllAsync();

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Recurrences fetched successfully.",
                Data = result
            });
        }

        [HttpGet("{id:long}")]
        public async Task<IActionResult> GetById(long id)
        {
            var result = await _meetingRecurrenceService.GetByIdAsync(id);

            if (result == null)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Recurrence not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Recurrence fetched successfully.",
                Data = result
            });
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateMeetingRecurrenceRequest request)
        {
            var result = await _meetingRecurrenceService.CreateAsync(request);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Recurrence created successfully.",
                Data = result
            });
        }

        [HttpPut("{id:long}")]
        public async Task<IActionResult> Update(long id, CreateMeetingRecurrenceRequest request)
        {
            var updated = await _meetingRecurrenceService.UpdateAsync(id, request);

            if (!updated)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Recurrence not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Recurrence updated successfully."
            });
        }

        [HttpDelete("{id:long}")]
        public async Task<IActionResult> Delete(long id)
        {
            var deleted = await _meetingRecurrenceService.DeleteAsync(id);

            if (!deleted)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Recurrence not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Recurrence deleted successfully."
            });
        }
    }
}
