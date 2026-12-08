using CorporateSafetyMeeting.API.Common;
using Microsoft.AspNetCore.Mvc;

[Microsoft.AspNetCore.Authorization.Authorize(Policy = "Planner")]
    [ApiController]
[Route("api/[controller]")]
public class MeetingModeMasterController : ControllerBase
{
    private readonly IMeetingModeMasterService _service;

    public MeetingModeMasterController(
        IMeetingModeMasterService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        try
        {
            var data = await _service.GetAllAsync();

            return Ok(new ApiResponse<List<MeetingModeMaster>>
            {
                Success = true,
                Message = "Meeting Modes fetched successfully.",
                Data = data
            });
        }
        catch (Exception ex)
        {
            return BadRequest(new ApiResponse<object>
            {
                Success = false,
                Message = ex.Message
            });
        }
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        try
        {
            var data = await _service.GetByIdAsync(id);

            if (data == null)
            {
                return NotFound(new ApiResponse<object>
                {
                    Success = false,
                    Message = "Meeting Mode not found."
                });
            }

            return Ok(new ApiResponse<MeetingModeMaster>
            {
                Success = true,
                Message = "Meeting Mode fetched successfully.",
                Data = data
            });
        }
        catch (Exception ex)
        {
            return BadRequest(new ApiResponse<object>
            {
                Success = false,
                Message = ex.Message
            });
        }
    }
}