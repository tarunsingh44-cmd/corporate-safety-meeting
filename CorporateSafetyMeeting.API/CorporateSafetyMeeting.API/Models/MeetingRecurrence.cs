using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingRecurrence
    {
        [Key]
        public long MeetingRecurrenceId { get; set; }

        public long MeetingSeriesId { get; set; }

        public int RecurrenceFrequencyId { get; set; }

        public int RepeatInterval { get; set; } = 1;

        public string? DaysOfWeek { get; set; }

        public int? DayOfMonth { get; set; }

        public int? MonthOfYear { get; set; }

        public string? RecurrenceEndType { get; set; }

        public DateOnly? EndDate { get; set; }

        public int? TotalOccurrences { get; set; }

        public DateTime CreatedOn { get; set; }

        // Navigation Properties
        public virtual MeetingSeries? MeetingSeries { get; set; }

        public virtual RecurrenceFrequencyMaster? RecurrenceFrequency { get; set; }
    }
}