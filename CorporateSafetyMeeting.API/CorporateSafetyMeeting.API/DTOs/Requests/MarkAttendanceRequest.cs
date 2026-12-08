namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    public class MarkAttendanceRequest
    {
        public long MeetingOccurrenceId { get; set; }

        public int EmployeeId { get; set; }

        public int AttendanceStatusId { get; set; }

        public string? Remarks { get; set; }
    }
}