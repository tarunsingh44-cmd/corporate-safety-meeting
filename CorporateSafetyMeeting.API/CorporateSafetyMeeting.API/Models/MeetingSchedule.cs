using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingSchedule
    {
        [Key]
        public long MeetingScheduleId { get; set; }

        public long MeetingSeriesId { get; set; }

        public DateOnly StartDate { get; set; }

        public TimeOnly StartTime { get; set; }

        public TimeOnly EndTime { get; set; }

        public string? TimeZone { get; set; }

        public string? PhysicalLocation { get; set; }

        public char OnlineMeetingEnabled { get; set; } = 'N';

        public char IsActive { get; set; } = 'Y';

        public DateTime CreatedOn { get; set; }

        // Navigation Property
        public virtual MeetingSeries? MeetingSeries { get; set; }
    }
}