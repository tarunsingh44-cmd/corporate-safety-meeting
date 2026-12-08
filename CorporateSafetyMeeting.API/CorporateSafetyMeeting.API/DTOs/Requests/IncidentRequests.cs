using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace CorporateSafetyMeeting.API.DTOs.Requests;

// The report itself; shared by creating and correcting a report.
public abstract class IncidentDetailsRequest
{
    [Required(ErrorMessage = "Enter a short title for the incident."), StringLength(200)]
    public string Title { get; set; } = string.Empty;

    [Required(ErrorMessage = "Choose the incident type."), StringLength(30)]
    public string IncidentType { get; set; } = string.Empty;

    [Required(ErrorMessage = "Choose the severity."), StringLength(10)]
    public string Severity { get; set; } = string.Empty;

    // Local date and time as the reporter saw it, without Z or an offset.
    [JsonRequired]
    public DateTime OccurredOn { get; set; }

    [StringLength(250)]
    public string? Location { get; set; }

    [Required(ErrorMessage = "Describe what happened."), StringLength(4000)]
    public string Description { get; set; } = string.Empty;

    [StringLength(2000)]
    public string? ImmediateAction { get; set; }

    [MaxLength(30, ErrorMessage = "Name at most 30 witnesses.")]
    public int[] WitnessIds { get; set; } = [];

    [MaxLength(30, ErrorMessage = "Name at most 30 people involved.")]
    public int[] InvolvedIds { get; set; } = [];

    // Where it happened. When creating, empty means the reporter's primary facility.
    [Range(1, long.MaxValue, ErrorMessage = "Choose a facility.")]
    public long? FacilityId { get; set; }
}

public sealed class CreateIncidentRequest : IncidentDetailsRequest
{
    // Administrators and organizers may record a report on someone's behalf. Employees always report as themselves.
    [Range(1, int.MaxValue)]
    public int? ReportedBy { get; set; }
}

public sealed class UpdateIncidentRequest : IncidentDetailsRequest
{
    // The Version the editor started from; a newer save in between is reported instead of overwritten.
    [Range(1, int.MaxValue, ErrorMessage = "Refresh the incident before saving.")]
    public int Version { get; set; }
}

public sealed class ChangeIncidentStatusRequest
{
    [Required(ErrorMessage = "Choose a status."), RegularExpression("^(Open|Under review|Closed)$", ErrorMessage = "Choose Open, Under review or Closed.")]
    public string Status { get; set; } = string.Empty;

    // Required when closing (the outcome) and when reopening a closed incident (the reason).
    [StringLength(2000, ErrorMessage = "Keep the note to 2000 characters.")]
    public string? Note { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Refresh the incident before saving.")]
    public int Version { get; set; }
}

public sealed class CreateIncidentMeetingRequest
{
    [Required(ErrorMessage = "Enter a meeting title."), StringLength(300)]
    public string Title { get; set; } = string.Empty;

    [Range(1, int.MaxValue, ErrorMessage = "Choose a meeting mode.")]
    public int MeetingModeId { get; set; }

    [JsonRequired]
    public DateOnly Date { get; set; }

    [JsonRequired]
    public TimeOnly StartTime { get; set; }

    [JsonRequired]
    public TimeOnly EndTime { get; set; }

    [StringLength(100)]
    public string? TimeZone { get; set; }

    [StringLength(250)]
    public string? PhysicalLocation { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Choose the meeting host.")]
    public int HostEmployeeId { get; set; }

    [MaxLength(100, ErrorMessage = "Select at most 100 participants. Add more later from the participant list.")]
    public int[] ParticipantIds { get; set; } = [];
}
