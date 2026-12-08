using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace CorporateSafetyMeeting.API.Controllers;

[ApiController, Route("api/MeetingReports/{id:long}"), Authorize(Policy = "Workspace")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MeetingReportsController(MeetingReportService service) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(long id) => Ok(new ApiResponse<object> { Success = true, Data = await service.GetAsync(id) });
    [HttpGet("{kind}")]
    public async Task<IActionResult> Export(long id, string kind)
    {
        var file = await service.ExportAsync(id, kind);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox; base-uri 'none'; form-action 'none'";
        return File(file.Bytes, file.ContentType, file.Filename);
    }
}
