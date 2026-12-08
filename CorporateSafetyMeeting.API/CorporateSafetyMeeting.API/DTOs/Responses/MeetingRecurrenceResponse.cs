namespace CorporateSafetyMeeting.API.DTOs.Responses
{
    public class MeetingRecurrenceResponse
    {
        public long MeetingRecurrenceId { get; set; }

        public long MeetingSeriesId { get; set; }

        public int RecurrenceFrequencyId { get; set; }

        public string? FrequencyName { get; set; }

        public int RepeatInterval { get; set; }

        public string? DaysOfWeek { get; set; }

        public int? DayOfMonth { get; set; }

        public int? MonthOfYear { get; set; }

        public string? RecurrenceEndType { get; set; }

        public DateOnly? EndDate { get; set; }

        public int? TotalOccurrences { get; set; }

        public DateTime CreatedOn { get; set; }
    }
}