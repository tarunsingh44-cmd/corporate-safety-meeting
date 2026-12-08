namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingOccurrence
    {
        public long MeetingOccurrenceId { get; set; }

        public long MeetingSeriesId { get; set; }
        public long? FacilityId { get; set; }
        public string? FacilityPath { get; set; }
        public long[] FacilityAncestorIds { get; set; } = [];

        public string MeetingCode { get; set; } = string.Empty;

        public DateOnly OccurrenceDate { get; set; }

        // IANA zone of the local ScheduledStart/End clock values (for example Asia/Kolkata).
        public string TimeZone { get; set; } = "Asia/Kolkata";

        public DateTime ScheduledStartDateTime { get; set; }

        public DateTime ScheduledEndDateTime { get; set; }

        public DateTime? ActualStartDateTime { get; set; }

        public DateTime? ActualEndDateTime { get; set; }

        public int MeetingStatusId { get; set; }

        public string? MeetingLink { get; set; }

        public string? PhysicalLocation { get; set; }

        public int? CancelledBy { get; set; }

        public DateTime? CancelledOn { get; set; }

        public string? CancellationReason { get; set; }

        public int CreatedBy { get; set; }

        public DateTime CreatedOn { get; set; }

        public int? ModifiedBy { get; set; }

        public DateTime? ModifiedOn { get; set; }

        // Navigation Properties

        public virtual MeetingSeries? MeetingSeries { get; set; }

        public virtual MeetingStatusMaster? MeetingStatus { get; set; }
    }
}
