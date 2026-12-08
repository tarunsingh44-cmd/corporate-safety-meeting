namespace CorporateSafetyMeeting.API.Models;

public sealed class MeetingRoomPresence
{
    public string ConnectionId { get; set; } = "";
    public long MeetingOccurrenceId { get; set; }
    public int EmployeeId { get; set; }
    [System.ComponentModel.DataAnnotations.Schema.NotMapped]
    public long? GuestId { get; set; }
    public Guid SessionId { get; set; }
    public Guid InstanceId { get; set; }
    public DateTime LastSeenOn { get; set; }
}

public sealed class MeetingAttendanceInterval
{
    public long Id { get; set; }
    public long MeetingAttendanceId { get; set; }
    public DateTime JoinedOn { get; set; }
    public DateTime? LeftOn { get; set; }
    public DateTime LastSeenOn { get; set; }
    public string? CloseReason { get; set; }
}
