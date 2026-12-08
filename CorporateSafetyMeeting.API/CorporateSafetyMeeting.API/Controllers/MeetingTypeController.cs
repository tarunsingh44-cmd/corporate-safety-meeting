using CorporateSafetyMeeting.API.Common;
using Microsoft.AspNetCore.Mvc;

[Microsoft.AspNetCore.Authorization.Authorize(Policy = "Planner")]
    [ApiController]
[Route("api/[controller]")]
public class MeetingTypeController : ControllerBase
{
    private readonly IMeetingTypeService _service;

    public MeetingTypeController(
        IMeetingTypeService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        try
        {
            var data = await _service.GetAllAsync();

            return Ok(new ApiResponse<List<MeetingType>>
            {
                Success = true,
                Message = "Meeting Types fetched successfully.",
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
                    Message = "Meeting Type not found."
                });
            }

            return Ok(new ApiResponse<MeetingType>
            {
                Success = true,
                Message = "Meeting Type fetched successfully.",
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