namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed class IncidentResponse
{
    public long IncidentId { get; set; }
    public string IncidentNumber { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string IncidentType { get; set; } = string.Empty;
    public string Severity { get; set; } = string.Empty;
    public DateTime OccurredOn { get; set; }
    public string? Location { get; set; }
    public string Description { get; set; } = string.Empty;
    public string? ImmediateAction { get; set; }
    public int ReportedBy { get; set; }
    public string ReportedByName { get; set; } = string.Empty;
    public string ReportedByCode { get; set; } = string.Empty;
    public DateTime CreatedOn { get; set; }
    public long? MeetingOccurrenceId { get; set; }
    public string? MeetingCode { get; set; }
    public string? MeetingStatus { get; set; }
    public DateTime? MeetingStart { get; set; }
    public List<IncidentPersonResponse> People { get; set; } = [];
    public long? FacilityId { get; set; }
    public string? FacilityPath { get; set; }
    public string Status { get; set; } = "Open";
    public string? Outcome { get; set; }
    public DateTime? ClosedOn { get; set; }
    public string? ClosedByName { get; set; }
    public DateTime? ModifiedOn { get; set; }
    public int Version { get; set; }
    // The signed-in person may correct the report (the reporter while it is Open; otherwise administrators and the
    // facility's organizers until it is closed) / change its status and arrange the review meeting.
    public bool CanEdit { get; set; }
    public bool CanManage { get; set; }
    // Filled when a single incident is requested; newest first.
    public List<IncidentHistoryResponse>? History { get; set; }
}

public sealed class IncidentHistoryResponse
{
    public long Id { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? Note { get; set; }
    public List<string> Changes { get; set; } = [];
    public string ChangedByName { get; set; } = string.Empty;
    public DateTime ChangedOn { get; set; }
}

public sealed record IncidentFacilityOption(long Id, string Path);

public sealed class IncidentPersonResponse
{
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = string.Empty;
    public string EmployeeCode { get; set; } = string.Empty;
    public string Involvement { get; set; } = string.Empty;
}

public sealed class IncidentPersonOption
{
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = string.Empty;
    public string EmployeeCode { get; set; } = string.Empty;
    public string? Department { get; set; }
}

public sealed class IncidentOptionsResponse
{
    public List<string> IncidentTypes { get; set; } = [];
    public List<string> Severities { get; set; } = [];
    public List<IncidentPersonOption> People { get; set; } = [];
    public List<NamedMeetingLookupResponse> MeetingModes { get; set; } = [];
    public int CurrentEmployeeId { get; set; }
    public bool CanChooseReporter { get; set; }
    public bool CanCreateMeeting { get; set; }
    public bool ReviewMeetingTypeAvailable { get; set; }
    public List<string> Statuses { get; set; } = [];
    public List<IncidentFacilityOption> Facilities { get; set; } = [];
    public long? DefaultFacilityId { get; set; }
    // Facilities an organizer looks after (their own and everything below them). Null for administrators: all.
    public List<long>? ManagedFacilityIds { get; set; }
}

public sealed class IncidentMeetingResponse
{
    public long MeetingOccurrenceId { get; set; }
    public string MeetingCode { get; set; } = string.Empty;
    public int ParticipantCount { get; set; }
}
