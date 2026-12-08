using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.DTOs.Requests;

public class CreateMeetingMinutesRequest
{
    [Range(1, long.MaxValue)] public long MeetingOccurrenceId { get; set; }
    [StringLength(20_000)] public string? Summary { get; set; }
    [StringLength(20_000)] public string? Discussion { get; set; }
    [StringLength(20_000)] public string? Decision { get; set; }
    [StringLength(20_000)] public string? Conclusion { get; set; }
    public int? PreparedBy { get; set; }
    // Old contract fields remain accepted only for a draft. Approval uses a separate operation.
    public int? ApprovedBy { get; set; }
    [RegularExpression("N")] public char IsFinal { get; set; } = 'N';
}
public sealed class UpdateMeetingMinutesRequest : CreateMeetingMinutesRequest
{
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
}
public class MinutesVersionRequest
{
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
}
public sealed class ReopenMeetingMinutesRequest : MinutesVersionRequest
{
    private string reason = "";
    [Required, StringLength(500)] public string Reason { get => reason; set => reason = value?.Trim() ?? ""; }
}
