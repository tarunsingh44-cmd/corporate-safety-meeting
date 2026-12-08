using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.DTOs.Requests;

public sealed class AutomaticReminderRequest {
    [Range(1, long.MaxValue)] public long InvitationId { get; set; }
    [Range(1, 10080)] public int MinutesBefore { get; set; }
    [RegularExpression("[0-9]{1,20}")] public string? Version { get; set; }
}
public sealed class CancelAutomaticReminderRequest {
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
}
