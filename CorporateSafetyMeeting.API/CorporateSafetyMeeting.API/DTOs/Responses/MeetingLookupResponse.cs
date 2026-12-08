namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed class RecurrenceFrequencyLookupResponse
{
    public int RecurrenceFrequencyId { get; set; }
    public string FrequencyName { get; set; } = string.Empty;
}

public sealed class EmployeeLookupResponse
{
    public long[] FacilityIds { get; set; } = [];
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = string.Empty;
    public string EmployeeCode { get; set; } = string.Empty;
}

public sealed class NamedMeetingLookupResponse
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
}
