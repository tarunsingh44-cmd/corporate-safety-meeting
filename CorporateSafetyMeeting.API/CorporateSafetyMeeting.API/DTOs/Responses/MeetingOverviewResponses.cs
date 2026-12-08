namespace CorporateSafetyMeeting.API.DTOs.Responses;

// Counts per view, independent of search, status and date filters, for the Overview's summary cards.
public sealed record MeetingOverviewCounts(int Today, int Week, int Upcoming, int Active, int Overdue, int Past, int All);

public sealed record MeetingOverviewPage(
    DateOnly Today, string View, MeetingOverviewCounts Counts, MeetingOccurrenceResponse? Featured,
    List<MeetingOccurrenceResponse> Items, int Total, int Page, int PageSize);
