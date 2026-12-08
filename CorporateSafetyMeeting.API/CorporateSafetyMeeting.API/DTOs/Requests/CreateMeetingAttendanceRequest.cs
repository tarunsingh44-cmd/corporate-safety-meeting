namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    public class CreateMeetingAttendanceRequest
    {
        public long MeetingOccurrenceId { get; set; }

        public int EmployeeId { get; set; }

        public int AttendanceStatusId { get; set; }

        public DateTime? JoinTime { get; set; }

        public DateTime? LeaveTime { get; set; }

        public int? DurationMinutes { get; set; }

        public string? Remarks { get; set; }

        public int? ApprovedBy { get; set; }
    }
}