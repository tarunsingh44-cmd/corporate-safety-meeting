using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingAgenda
    {
        [Key]
        public long MeetingAgendaId { get; set; }

        public long MeetingOccurrenceId { get; set; }

        public int SequenceNo { get; set; }

        public string AgendaTitle { get; set; } = string.Empty;

        public string? AgendaDescription { get; set; }

        public int? PresenterEmployeeId { get; set; }

        public int? EstimatedMinutes { get; set; }

        public string? Remarks { get; set; }

        public char IsDeleted { get; set; } = 'N';

        public int? DeletedBy { get; set; }

        public DateTime? DeletedOn { get; set; }

        public string? DeleteReason { get; set; }

        public int CreatedBy { get; set; }

        public DateTime? CreatedOn { get; set; }

        public int? ModifiedBy { get; set; }

        public DateTime? ModifiedOn { get; set; }

        public int AgendaStatusId { get; set; }

        // Navigation Properties

        public virtual MeetingOccurrence? MeetingOccurrence { get; set; }

        public virtual AgendaStatusMaster? AgendaStatus { get; set; }
    }
}
