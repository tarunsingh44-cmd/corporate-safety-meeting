using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace CorporateSafetyMeeting.API.DTOs.Requests;

// One-page "Plan a meeting": series, schedule, optional repeat rule, meetings and participants in one request.
public sealed class PlanMeetingRequest : IValidatableObject
{
    [Required, StringLength(300)] public string Title { get; set; } = "";
    [StringLength(20)] public string? MeetingCodePrefix { get; set; }
    [Range(1, int.MaxValue)] public int MeetingTypeId { get; set; }
    [Range(1, int.MaxValue)] public int MeetingModeId { get; set; }
    [Range(typeof(long), "1", "9223372036854775807")] public long? FacilityId { get; set; }
    public long? FacilityVersion { get; set; }
    [StringLength(1000)] public string? Description { get; set; }

    [JsonRequired] public DateOnly Date { get; set; }
    [JsonRequired] public TimeOnly StartTime { get; set; }
    [JsonRequired] public TimeOnly EndTime { get; set; }
    [StringLength(100)] public string? TimeZone { get; set; }
    [StringLength(250)] public string? PhysicalLocation { get; set; }

    // Null for a one-off meeting.
    public PlanRepeatRequest? Repeat { get; set; }

    [Range(1, int.MaxValue)] public int HostEmployeeId { get; set; }
    [MaxLength(500)] public int[] ParticipantIds { get; set; } = [];

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (string.IsNullOrWhiteSpace(Title)) yield return new ValidationResult("Enter a meeting title.", [nameof(Title)]);
        if (ParticipantIds.Any(id => id <= 0)) yield return new ValidationResult("Choose participants from the employee list.", [nameof(ParticipantIds)]);
    }
}

public sealed class PlanRepeatRequest
{
    [Range(1, int.MaxValue)] public int RecurrenceFrequencyId { get; set; }
    [Range(1, 1000)] public int RepeatInterval { get; set; } = 1;
    [StringLength(100)] public string? DaysOfWeek { get; set; }
    [Range(1, 31)] public int? DayOfMonth { get; set; }
    [Range(1, 12)] public int? MonthOfYear { get; set; }
    [Required, RegularExpression("^(Never|Date|Occurrences)$")] public string? RecurrenceEndType { get; set; }
    public DateOnly? EndDate { get; set; }
    [Range(1, 1000)] public int? TotalOccurrences { get; set; }
}

// Adds several employees at once, to one meeting or to a series' default list.
public sealed class AddPeopleRequest
{
    [Required, MinLength(1), MaxLength(500)] public int[] EmployeeIds { get; set; } = [];
    [Range(1, int.MaxValue)] public int ParticipantRoleId { get; set; }
    [RegularExpression("^[YN]$", ErrorMessage = "IsRequired must be Y or N.")] public char IsRequired { get; set; } = 'Y';
    // Series list only: also add these people to the series' upcoming meetings that have not started.
    public bool ApplyToUpcoming { get; set; }
}
