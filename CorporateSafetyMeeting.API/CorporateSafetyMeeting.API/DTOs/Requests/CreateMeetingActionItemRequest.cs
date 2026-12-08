using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.DTOs.Requests;

public class CreateMeetingActionItemRequest
{
    [Range(1, long.MaxValue)] public long MeetingOccurrenceId { get; set; }
    [Range(1, long.MaxValue)] public long? MeetingAgendaId { get; set; }
    private string description = "";
    [Required, StringLength(5000)] public string ActionDescription { get => description; set => description = value?.Trim() ?? ""; }
    [Required, Range(1, int.MaxValue)] public int? AssignedToEmployeeId { get; set; }
    [Required] public DateOnly? TargetDate { get; set; }
    [Range(1, int.MaxValue)] public int PriorityId { get; set; }
    public int? CreatedBy { get; set; } // Ignored: the authenticated actor is used.
    public int? ActionItemStatusId { get; set; } // Explicitly rejected; use the transition endpoint.
}
public sealed class UpdateMeetingActionItemRequest : CreateMeetingActionItemRequest
{
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
}
public sealed class TransitionActionItemRequest
{
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
    [Required, RegularExpression("start|complete|cancel|reopen")] public string Action { get; set; } = "";
    private string note = "";
    [StringLength(500)] public string Note { get => note; set => note = value?.Trim() ?? ""; }
}
