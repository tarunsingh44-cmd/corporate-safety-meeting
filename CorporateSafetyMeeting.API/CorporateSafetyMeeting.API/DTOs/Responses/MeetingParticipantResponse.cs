namespace CorporateSafetyMeeting.API.DTOs.Responses
{
    public class MeetingParticipantResponse
    {
        public long MeetingParticipantId { get; set; }

        public long MeetingOccurrenceId { get; set; }

        public string MeetingCode { get; set; } = string.Empty;
        public string MeetingTitle { get; set; } = string.Empty;
        public string EmployeeName { get; set; } = string.Empty;
        public string EmployeeCode { get; set; } = string.Empty;
        public string ParticipantRoleName { get; set; } = string.Empty;
        public string InvitationStatusName { get; set; } = string.Empty;
        public string? AttendanceStatusName { get; set; }

        public int EmployeeId { get; set; }

        public int ParticipantRoleId { get; set; }

        public int InvitationStatusId { get; set; }

        public int? AttendanceStatusId { get; set; }

        public char IsRequired { get; set; }

        public DateTime? JoinTime { get; set; }

        public DateTime? LeaveTime { get; set; }

        public string? Remarks { get; set; }

        public char IsDeleted { get; set; }

        public int CreatedBy { get; set; }

        public DateTime CreatedOn { get; set; }

        public int? ModifiedBy { get; set; }

        public DateTime? ModifiedOn { get; set; }

        public int? DeletedBy { get; set; }
        public DateTime? DeletedOn { get; set; }
        public string? DeleteReason { get; set; }
    }
}
