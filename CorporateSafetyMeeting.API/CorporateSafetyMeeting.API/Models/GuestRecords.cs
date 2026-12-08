namespace CorporateSafetyMeeting.API.Models;
public sealed class GuestInvitation
{
 public long Id { get; set; } public long MeetingOccurrenceId { get; set; }
 public string Name { get; set; } = ""; public string Email { get; set; } = ""; public string TokenHash { get; set; } = "";
 public int Version { get; set; } = 1; public int CreatedBy { get; set; } public DateTime CreatedOn { get; set; }
 public DateTime ExpiresAt { get; set; } public DateTime? TokenUsedOn { get; set; } public DateTime? RevokedOn { get; set; }
}
public sealed class GuestSession
{
 public Guid Id { get; set; } public long GuestId { get; set; } public int Version { get; set; } public DateTime ExpiresAt { get; set; }
}
public sealed class GuestRoomPresence
{
 public string ConnectionId { get; set; } = ""; public long MeetingOccurrenceId { get; set; } public long GuestId { get; set; }
 public Guid SessionId { get; set; } public Guid InstanceId { get; set; } public DateTime LastSeenOn { get; set; }
}
public sealed class GuestRoomVisit
{
 public long Id { get; set; } public long MeetingOccurrenceId { get; set; } public long GuestId { get; set; }
 public DateTime JoinedOn { get; set; } public DateTime? LeftOn { get; set; } public DateTime LastSeenOn { get; set; }
 public string? CloseReason { get; set; }
}
