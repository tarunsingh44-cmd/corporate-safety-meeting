using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CorporateSafetyMeeting.API.Controllers;

[ApiController, Route("api/AttendanceReports/{id:long}"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AttendanceReportsController(AttendanceReportService service) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(long id) => Ok(new ApiResponse<object> { Success = true, Data = await service.GetAsync(id) });
    [HttpGet("{kind}.csv")]
    public async Task<IActionResult> Export(long id, string kind)
    {
        var csv = await service.ExportAsync(id, kind);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(csv.Bytes, "text/csv; charset=utf-8", csv.Filename);
    }
}
