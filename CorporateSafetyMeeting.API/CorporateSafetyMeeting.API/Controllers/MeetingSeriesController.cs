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
    [MeetingScope(MeetingResource.Series)]
    [Route("api/[controller]")]
    public class MeetingSeriesController : ControllerBase
    {
        private readonly IMeetingSeriesService _meetingSeriesService;

        public MeetingSeriesController(IMeetingSeriesService meetingSeriesService)
        {
            _meetingSeriesService = meetingSeriesService;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] bool includeInactive = false)
        {
            var result = await _meetingSeriesService.GetAllAsync(includeInactive);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Series fetched successfully.",
                Data = result
            });
        }

        [HttpGet("{id:long}")]
        public async Task<IActionResult> GetById(long id)
        {
            var result = await _meetingSeriesService.GetByIdAsync(id);

            if (result == null)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Series not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Series fetched successfully.",
                Data = result
            });
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateMeetingSeriesRequest request)
        {
            var result = await _meetingSeriesService.CreateAsync(request);

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Series created successfully.",
                Data = result
            });
        }

        [HttpPut("{id:long}")]
        public async Task<IActionResult> Update(long id, CreateMeetingSeriesRequest request)
        {
            var updated = await _meetingSeriesService.UpdateAsync(id, request);

            if (!updated)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Series not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Series updated successfully."
            });
        }

        // Deactivated items stay listed with ?includeInactive=true and can be restored here.
        [HttpPost("{id:long}/restore")]
        public async Task<IActionResult> Restore(long id) => await _meetingSeriesService.RestoreAsync(id) switch
        {
            null => NotFound(new ApiResponse<object> { Success = false, Message = "Meeting series not found." }),
            false => Conflict(new ApiResponse<object> { Success = false, Message = "This meeting series is already active. Refresh the list." }),
            true => Ok(new ApiResponse<object> { Success = true, Message = "Meeting series restored. Its existing meetings were kept; restore its schedule too if you want to generate more." })
        };

        [HttpDelete("{id:long}")]
        public async Task<IActionResult> Delete(long id)
        {
            var deleted = await _meetingSeriesService.DeleteAsync(id);

            if (!deleted)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Series not found."
                });
            }

            return Ok(new ApiResponse<object>
            {
                Success = true,
                Message = "Meeting Series deleted successfully."
            });
        }
    }
}
