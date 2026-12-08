namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed class AutomaticReminderResponse {
    public long Id { get; set; }
    public long InvitationId { get; set; }
    public long MeetingOccurrenceId { get; set; }
    public int Revision { get; set; }
    public int MinutesBefore { get; set; }
    public DateTime DueOn { get; set; }
    public string State { get; set; } = "";
    public int ScheduledBy { get; set; }
    public DateTime CreatedOn { get; set; }
    public DateTime ModifiedOn { get; set; }
    public int ModifiedBy { get; set; }
    public DateTime? FinishedOn { get; set; }
    public int DeliveredCount { get; set; }
    public string? Result { get; set; }
    public string Version { get; set; } = "";
}
