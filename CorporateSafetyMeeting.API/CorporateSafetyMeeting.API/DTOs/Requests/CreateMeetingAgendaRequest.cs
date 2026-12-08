using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.DTOs.Requests;
public class CreateMeetingAgendaRequest
{
    [Range(1, long.MaxValue)] public long MeetingOccurrenceId { get; set; }
    [Range(1, 1_000_000)] public int SequenceNo { get; set; }
    private string title = "";
    [Required, StringLength(300)] public string AgendaTitle { get => title; set => title = value?.Trim() ?? ""; }
    [StringLength(10_000)] public string? AgendaDescription { get; set; }
    [Range(1, int.MaxValue)] public int? PresenterEmployeeId { get; set; }
    [Range(1, 1440)] public int? EstimatedMinutes { get; set; }
    [StringLength(500)] public string? Remarks { get; set; }
    public int CreatedBy { get; set; }
    // Retained for compatibility. Planning accepts only the configured Pending status.
    public int AgendaStatusId { get; set; }
}
public sealed class UpdateMeetingAgendaRequest : CreateMeetingAgendaRequest
{
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
}
public class AgendaVersionRequest
{
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
}
public sealed class AgendaProgressRequest : AgendaVersionRequest
{
    [Required, RegularExpression("^(start|complete|skip|defer|reopen)$")] public string Action { get; set; } = "";
    private string? note;
    [StringLength(500)] public string? Note { get => note; set => note = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); }
}
public sealed class RemoveMeetingAgendaRequest : AgendaVersionRequest
{
    private string reason = "";
    [Required, StringLength(500)] public string Reason { get => reason; set => reason = value?.Trim() ?? ""; }
}
public sealed class AgendaOrderEntry : AgendaVersionRequest
{
    [Range(1, long.MaxValue)] public long MeetingAgendaId { get; set; }
}
public sealed class ReorderMeetingAgendaRequest
{
    [Required, MinLength(1), MaxLength(500)] public List<AgendaOrderEntry> Items { get; set; } = [];
}
