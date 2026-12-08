using CorporateSafetyMeeting.API.Auth;
namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    public class CreateMeetingOccurrenceRequest : ISeriesScopedRequest
    {
        public long MeetingSeriesId { get; set; }

        public string MeetingCode { get; set; } = string.Empty;

        public DateOnly OccurrenceDate { get; set; }

        public DateTime ScheduledStartDateTime { get; set; }

        public DateTime ScheduledEndDateTime { get; set; }

        public int MeetingStatusId { get; set; }

        public string? MeetingLink { get; set; }

        public string? PhysicalLocation { get; set; }

        // IANA zone of the scheduled clock times. Omit to use the series schedule zone (or Asia/Kolkata).
        [System.ComponentModel.DataAnnotations.StringLength(100)]
        public string? TimeZone { get; set; }

        public int CreatedBy { get; set; }
    }
}