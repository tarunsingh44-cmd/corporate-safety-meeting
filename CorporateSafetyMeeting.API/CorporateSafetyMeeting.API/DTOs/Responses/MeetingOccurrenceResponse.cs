namespace CorporateSafetyMeeting.API.DTOs.Responses
{
    public class MeetingOccurrenceResponse
    {
        public long MeetingOccurrenceId { get; set; }

        public long MeetingSeriesId { get; set; }
        public string TimeZone { get; set; } = "Asia/Kolkata";
        // Not started and past its latest allowed start: reschedule or cancel.
        public bool IsOverdue { get; set; }
        // UTC instants between which Start is allowed (null if the zone/clocks cannot be converted).
        public DateTime? StartAvailableFromUtc { get; set; }
        public DateTime? StartAvailableUntilUtc { get; set; }
        public long? FacilityId { get; set; }
        public string? FacilityPath { get; set; }
        public long[] FacilityAncestorIds { get; set; } = [];

        public string MeetingCode { get; set; } = string.Empty;
        public string MeetingTitle { get; set; } = string.Empty;

        public DateOnly OccurrenceDate { get; set; }

        public DateTime ScheduledStartDateTime { get; set; }

        public DateTime ScheduledEndDateTime { get; set; }

        public DateTime? ActualStartDateTime { get; set; }

        public DateTime? ActualEndDateTime { get; set; }

        public int MeetingStatusId { get; set; }

        public string? StatusName { get; set; }

        public string? MeetingLink { get; set; }

        public string? PhysicalLocation { get; set; }

        public int? CancelledBy { get; set; }
        public DateTime? CancelledOn { get; set; }
        public string? CancellationReason { get; set; }
        public int? ModifiedBy { get; set; }
        public DateTime? ModifiedOn { get; set; }
        public bool CanManageParticipants { get; set; }
        public List<string> AllowedActions { get; set; } = [];

        public int CreatedBy { get; set; }

        public DateTime CreatedOn { get; set; }
    }
}
