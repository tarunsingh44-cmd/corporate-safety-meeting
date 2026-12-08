using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.DTOs.Requests;
public class InvitationPreviewRequest {
    // Ignored: invitations use the meeting's stored time zone. Kept so older clients still validate.
    [StringLength(100)] public string? TimeZone { get; set; }
    [StringLength(2000)] public string Instructions { get; set; } = "";
    [Required, MinLength(1), MaxLength(500)] public List<long> ParticipantIds { get; set; } = [];
}
public sealed class PublishInvitationRequest : InvitationPreviewRequest {
    [Required, RegularExpression("[A-F0-9]{64}")] public string PreviewToken { get; set; } = "";
}
public sealed class ReminderRequest {
    [Range(1,long.MaxValue)] public long InvitationId { get; set; }
}
public sealed class InvitationResponseRequest {
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
    [Required, RegularExpression("Accepted|Declined|Tentative")] public string Response { get; set; } = "";
}
