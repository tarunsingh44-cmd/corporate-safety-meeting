namespace CorporateSafetyMeeting.API.DTOs.Responses
{
    public class MeetingScheduleResponse
    {
        public long MeetingScheduleId { get; set; }

        public long MeetingSeriesId { get; set; }

        public string? MeetingTitle { get; set; }

        public DateOnly StartDate { get; set; }

        public TimeOnly StartTime { get; set; }

        public TimeOnly EndTime { get; set; }

        public string? TimeZone { get; set; }

        public string? PhysicalLocation { get; set; }

        public char OnlineMeetingEnabled { get; set; }

        public char IsActive { get; set; }

        public DateTime CreatedOn { get; set; }
    }
}