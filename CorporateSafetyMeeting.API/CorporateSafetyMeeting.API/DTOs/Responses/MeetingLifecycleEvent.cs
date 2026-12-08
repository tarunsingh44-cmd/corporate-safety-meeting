using System.Text.Json;

namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed class MeetingLifecycleEvent
{
    public long MeetingAuditLogId { get; set; }
    public string ActionType { get; set; } = "";
    public int ChangedBy { get; set; }
    public string ChangedByName { get; set; } = "";
    public DateTime? ChangedOn { get; set; }
    public string? Remarks { get; set; }
    public JsonElement? OldValue { get; set; }
    public JsonElement? NewValue { get; set; }
}
