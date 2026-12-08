using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CorporateSafetyMeeting.API.Common;

// Applied to meeting configuration and occurrence controllers. Unexpected failures remain server errors.
public sealed class ApiValidationFilter : IExceptionFilter
{
    public void OnException(ExceptionContext context)
    {
        var status = StatusCodes.Status400BadRequest;
        string? message = context.Exception is RequestValidationException validation ? validation.Message : null;
        if (context.Exception is Services.Implementations.DocumentScanUnavailableException scan) { status = StatusCodes.Status503ServiceUnavailable; message = scan.Message; }
        if (context.Exception is RequestConflictException conflict)
        {
            status = StatusCodes.Status409Conflict;
            message = conflict.Message;
        }
        if (context.Exception is DbUpdateException { InnerException: PostgresException databaseError })
        {
            // Handle constraint races without returning internal SQL or database details.
            switch (databaseError.SqlState)
            {
                case PostgresErrorCodes.ForeignKeyViolation:
                    message = "A related record is no longer available. Refresh and select valid records.";
                    break;
                case PostgresErrorCodes.UniqueViolation:
                    status = StatusCodes.Status409Conflict;
                    message = "A record with these values already exists.";
                    break;
                case PostgresErrorCodes.CheckViolation:
                    message = "The supplied values do not satisfy the meeting's data rules.";
                    break;
                case PostgresErrorCodes.StringDataRightTruncation:
                    message = "One or more values exceed the permitted length.";
                    break;
            }
        }
        if (context.Exception is CorporateSafetyMeeting.API.Auth.MeetingAccessException access)
        { status = access.Status; message = access.Message; }
        if (message is null) return;
        context.Result = new ObjectResult(new ApiResponse<object>
        {
            Success = false, Message = message, Errors = [message]
        }) { StatusCode = status };
        context.ExceptionHandled = true;
    }
}
