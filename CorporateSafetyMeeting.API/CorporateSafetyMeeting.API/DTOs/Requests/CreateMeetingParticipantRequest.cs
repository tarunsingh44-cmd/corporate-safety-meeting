using CorporateSafetyMeeting.API.Auth;
namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    using System.ComponentModel.DataAnnotations;

    public class CreateMeetingParticipantRequest : IOccurrenceScopedRequest
    {
        [Range(typeof(long), "1", "9223372036854775807")]
        public long MeetingOccurrenceId { get; set; }

        [Range(1, int.MaxValue)]
        public int EmployeeId { get; set; }

        [Range(1, int.MaxValue)]
        public int ParticipantRoleId { get; set; }

        [Range(1, int.MaxValue)]
        public int InvitationStatusId { get; set; }

        [Range(1, int.MaxValue)]
        public int? AttendanceStatusId { get; set; }

        [RegularExpression("^[YN]$", ErrorMessage = "IsRequired must be Y or N.")]
        public char IsRequired { get; set; } = 'Y';

        [StringLength(500)]
        public string? Remarks { get; set; }

        [Range(1, int.MaxValue)]
        public int CreatedBy { get; set; }

        [Range(1, int.MaxValue)]
        public int? ModifiedBy { get; set; }
    }
}
