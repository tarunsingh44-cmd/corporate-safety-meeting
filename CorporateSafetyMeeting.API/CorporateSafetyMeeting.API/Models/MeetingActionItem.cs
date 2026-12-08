using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingActionItem
    {
        [Key]
        public long MeetingActionItemId { get; set; }

        public long MeetingOccurrenceId { get; set; }

        public long? MeetingAgendaId { get; set; }

        public string ActionDescription { get; set; } = string.Empty;

        public int? AssignedToEmployeeId { get; set; }

        public DateOnly? TargetDate { get; set; }

        public int? ClosedBy { get; set; }

        public DateTime? ClosedOn { get; set; }

        public char? IsDeleted { get; set; } = 'N';

        public int CreatedBy { get; set; }

        public DateTime? CreatedOn { get; set; }

        public int? ModifiedBy { get; set; }

        public DateTime? ModifiedOn { get; set; }

        public int PriorityId { get; set; }

        public int ActionItemStatusId { get; set; }

        // Navigation

        public virtual MeetingOccurrence? MeetingOccurrence { get; set; }

        public virtual MeetingAgenda? MeetingAgenda { get; set; }

        public virtual PriorityMaster? Priority { get; set; }

        public virtual ActionItemStatusMaster? ActionItemStatus { get; set; }
    }
}
