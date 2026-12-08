namespace CorporateSafetyMeeting.API.DTOs.Responses;

public class MinutesSnapshot
{
    public long MeetingMinutesId { get; set; }
    public long MeetingOccurrenceId { get; set; }
    public string? Summary { get; set; }
    public string? Discussion { get; set; }
    public string? Decision { get; set; }
    public string? Conclusion { get; set; }
    public int? PreparedBy { get; set; }
    public DateTime? PreparedOn { get; set; }
    public int? ApprovedBy { get; set; }
    public DateTime? ApprovedOn { get; set; }
    public int? VersionNo { get; set; }
    public char? IsFinal { get; set; }
    public DateTime? CreatedOn { get; set; }
}
public sealed class MeetingMinutesResponse : MinutesSnapshot
{
    public string? PreparedByName { get; set; }
    public string? ApprovedByName { get; set; }
    public string Version { get; set; } = "";
}
public sealed record MeetingMinutesPage(long MeetingOccurrenceId, string MeetingCode, string MeetingTitle,
    string StatusName, bool CanManage, bool CanEdit, bool CanFinalize, bool CanReopen, string Message,
    MeetingMinutesResponse? Minutes);
public sealed record MinutesHistoryPage(List<MinutesHistoryEntry> Items, long? NextBeforeId);
public sealed record MinutesHistoryEntry(long AuditId, string ActionType, string ChangedByName,
    DateTime? ChangedOn, string? Remarks, int? RevisionNo);
public sealed record MinutesHistoryDetail(MinutesHistoryEntry Event, MinutesSnapshot? Before, MinutesSnapshot? After);
