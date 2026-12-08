using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingAttendance
    {
        [Key]
        public long MeetingAttendanceId { get; set; }

        public long MeetingOccurrenceId { get; set; }

        public int EmployeeId { get; set; }

        public int AttendanceStatusId { get; set; }

        public DateTime? JoinTime { get; set; }

        public DateTime? LeaveTime { get; set; }

        public int? DurationMinutes { get; set; }

        public string? Remarks { get; set; }

        public int? ApprovedBy { get; set; }

        public DateTime? ApprovedOn { get; set; }

        public DateTime CreatedOn { get; set; }

        // Navigation Properties
        public virtual MeetingOccurrence? MeetingOccurrence { get; set; }

        public virtual AttendanceStatusMaster? AttendanceStatus { get; set; }
    }
}