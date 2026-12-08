namespace CorporateSafetyMeeting.API.DTOs.Responses;
public sealed record InvitationSnapshot(long MeetingOccurrenceId, string MeetingCode, string Title, int ModeId, string ModeName,
    DateTime LocalStart, DateTime LocalEnd, string TimeZone, DateTime StartUtc, DateTime EndUtc, string? Location, string? MeetingLink, string Instructions);
public sealed record InvitationPreview(string PreviewToken, InvitationSnapshot Snapshot, List<InvitationPerson> Recipients);
public sealed class InvitationPerson {
    public long ParticipantId { get; set; }
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = "";
    public string EmployeeCode { get; set; } = "";
    public bool Eligible { get; set; }
    public string ParticipantVersion { get; set; } = "";
    public string EmployeeVersion { get; set; } = "";
    public string AccountVersion { get; set; } = "";
    public string? Response { get; set; }
    public DateTime? RespondedOn { get; set; }
    public DateTime? PublishedOn { get; set; }
    public DateTime? ReadOn { get; set; }
}
public sealed record InvitationManagerPage(long MeetingOccurrenceId, string MeetingCode, string MeetingTitle, string StatusName,
    bool CanPublish, bool CanRemind, string Message, long? InvitationId, int? Revision, InvitationSnapshot? Snapshot,
    bool Current, List<InvitationPerson> People, List<AutomaticReminderResponse> AutomaticReminders, string TimeZone);
public sealed record PublishResult(long InvitationId, int Revision, int Published, int AlreadyPublished);
public sealed record ReminderResult(int Published, int Skipped);
public sealed record InboxPage(List<InboxMessage> Items, long? NextBeforeId);
public sealed record InboxMessage(long Id, long MeetingOccurrenceId, long InvitationId, int Revision, string Kind, string? Note,
    DateTime CreatedOn, DateTime? ReadOn, string Response, DateTime? RespondedOn, string Version,
    InvitationSnapshot Snapshot, string MeetingStatus, bool CanRespond, string ResponseMessage);
