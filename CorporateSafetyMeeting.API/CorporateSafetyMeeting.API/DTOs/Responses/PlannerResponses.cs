namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed class PlannedMeeting
{
    public long MeetingOccurrenceId { get; set; }
    public string MeetingCode { get; set; } = "";
    public DateTime ScheduledStartDateTime { get; set; }
    public DateTime ScheduledEndDateTime { get; set; }
}

public sealed class PlanMeetingResponse
{
    public long MeetingSeriesId { get; set; }
    public string MeetingCodePrefix { get; set; } = "";
    public string TimeZone { get; set; } = "";
    public int MeetingCount { get; set; }
    public int ParticipantCount { get; set; }
    public bool RollingYear { get; set; }
    public PlannedMeeting First { get; set; } = new();
    public PlannedMeeting Last { get; set; } = new();
}

public sealed class SeriesPerson
{
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = "";
    public string EmployeeCode { get; set; } = "";
    public int ParticipantRoleId { get; set; }
    public string ParticipantRoleName { get; set; } = "";
    public char IsRequired { get; set; }
    public bool Archived { get; set; }
}

public sealed class SeriesPeoplePage
{
    public long MeetingSeriesId { get; set; }
    public string Title { get; set; } = "";
    public int UpcomingMeetings { get; set; }
    public List<SeriesPerson> People { get; set; } = [];
}

public sealed class AddPeopleResult
{
    public int Added { get; set; }
    public int Restored { get; set; }
    public int AlreadyListed { get; set; }
    // Series list only.
    public int AddedToList { get; set; }
    public int MeetingsUpdated { get; set; }
}
