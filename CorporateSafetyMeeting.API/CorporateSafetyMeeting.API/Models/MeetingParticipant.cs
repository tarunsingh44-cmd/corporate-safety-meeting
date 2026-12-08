using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingParticipant
    {
        [Key]
        public long MeetingParticipantId { get; set; }

        public long MeetingOccurrenceId { get; set; }

        public int EmployeeId { get; set; }

        public int ParticipantRoleId { get; set; }

        public int InvitationStatusId { get; set; }

        public int? AttendanceStatusId { get; set; }

        public char IsRequired { get; set; } = 'Y';

        public DateTime? JoinTime { get; set; }

        public DateTime? LeaveTime { get; set; }

        public string? Remarks { get; set; }

        public char IsDeleted { get; set; } = 'N';

        public int? DeletedBy { get; set; }

        public DateTime? DeletedOn { get; set; }

        public string? DeleteReason { get; set; }

        public int CreatedBy { get; set; }

        public DateTime CreatedOn { get; set; }

        public int? ModifiedBy { get; set; }

        public DateTime? ModifiedOn { get; set; }


        // Navigation Properties

        public virtual MeetingOccurrence? MeetingOccurrence { get; set; }
    }
}