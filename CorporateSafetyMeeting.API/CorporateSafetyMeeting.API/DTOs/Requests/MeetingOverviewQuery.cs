using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.DTOs.Requests;

// GET api/MeetingOccurrence/overview: one page of the signed-in person's meetings, filtered and counted on the server.
public sealed class MeetingOverviewQuery
{
    // today = scheduled today; week = today and the next 6 days; upcoming = in progress, today and later;
    // active = in progress; overdue = not started and past the latest allowed start; past = before today; all.
    [RegularExpression("^(today|week|upcoming|active|overdue|past|all)$", ErrorMessage = "Choose today, week, upcoming, active, overdue, past or all.")]
    public string View { get; set; } = "upcoming";

    [RegularExpression("^(Draft|Scheduled|Active|Completed|Cancelled|Closed)$", ErrorMessage = "Choose a valid meeting status.")]
    public string? Status { get; set; }

    [StringLength(100, ErrorMessage = "Search text must be 100 characters or fewer.")]
    public string? Search { get; set; }

    // The browser's calendar date, so "today" matches what the person sees. Ignored when more than a day away
    // from the server's date (then the application time zone decides).
    public DateOnly? Today { get; set; }

    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }

    [Range(1, 100_000, ErrorMessage = "Page must be 1 or more.")]
    public int Page { get; set; } = 1;

    [Range(1, 100, ErrorMessage = "Page size must be between 1 and 100.")]
    public int PageSize { get; set; } = 20;
}
