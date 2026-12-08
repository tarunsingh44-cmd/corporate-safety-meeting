using CorporateSafetyMeeting.API.Auth;
namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    using System.ComponentModel.DataAnnotations;

    public class CreateMeetingRecurrenceRequest : IValidatableObject, ISeriesScopedRequest
    {
        [Range(typeof(long), "1", "9223372036854775807")]
        public long MeetingSeriesId { get; set; }

        [Range(1, int.MaxValue)]
        public int RecurrenceFrequencyId { get; set; }

        [Range(1, 1000)]
        public int RepeatInterval { get; set; } = 1;

        [StringLength(100)]
        public string? DaysOfWeek { get; set; }

        [Range(1, 31)]
        public int? DayOfMonth { get; set; }

        [Range(1, 12)]
        public int? MonthOfYear { get; set; }

        [Required, RegularExpression("^(Never|Date|Occurrences)$")]
        public string? RecurrenceEndType { get; set; }

        public DateOnly? EndDate { get; set; }

        [Range(1, 1000)]
        public int? TotalOccurrences { get; set; }

        public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
        {
            if (RecurrenceEndType == "Date" && EndDate is null)
                yield return new ValidationResult("An end date is required for Date recurrence.", [nameof(EndDate)]);
            if (RecurrenceEndType != "Date" && EndDate is not null)
                yield return new ValidationResult("An end date is only allowed for Date recurrence.", [nameof(EndDate)]);
            if (RecurrenceEndType == "Occurrences" && TotalOccurrences is null)
                yield return new ValidationResult("A total occurrence count is required.", [nameof(TotalOccurrences)]);
            if (RecurrenceEndType != "Occurrences" && TotalOccurrences is not null)
                yield return new ValidationResult("A total count is only allowed for Occurrences recurrence.", [nameof(TotalOccurrences)]);
        }
    }
}
