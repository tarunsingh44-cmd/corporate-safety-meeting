using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingSeries
    {
        [Key]
        public long MeetingSeriesId { get; set; }

        [Required]
        [MaxLength(20)]
        public string MeetingCodePrefix { get; set; } = string.Empty;

        [Required]
        [MaxLength(300)]
        public string Title { get; set; } = string.Empty;

        public int MeetingTypeId { get; set; }

        public long? MeetingTemplateId { get; set; }
        public long? FacilityId { get; set; }

        [MaxLength(100)]
        public string? Department { get; set; }

        public int MeetingModeId { get; set; }

        public string? Description { get; set; }

        [Required]
        public char IsRecurring { get; set; } = 'N';

        [Required]
        public char IsActive { get; set; } = 'Y';

        public int CreatedBy { get; set; }

        public DateTime CreatedOn { get; set; }

        public int? ModifiedBy { get; set; }

        public DateTime? ModifiedOn { get; set; }

        // Navigation Properties

        //public virtual MeetingType? MeetingType { get; set; }

        //public virtual MeetingTemplate? MeetingTemplate { get; set; }

        //public virtual MeetingModeMaster? MeetingMode { get; set; }

        //public virtual ICollection<MeetingOccurrence> MeetingOccurrences
        //    = new List<MeetingOccurrence>();

        //public virtual MeetingRecurrence? MeetingRecurrence { get; set; }
    }
}
