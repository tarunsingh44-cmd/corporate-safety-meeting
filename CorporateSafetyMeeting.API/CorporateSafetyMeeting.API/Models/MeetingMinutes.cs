using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class MeetingMinutes
    {
        [Key]
        public long MeetingMinutesId { get; set; }

        public long MeetingOccurrenceId { get; set; }

        public string? Summary { get; set; }

        public string? Discussion { get; set; }

        public string? Decision { get; set; }

        public string? Conclusion { get; set; }

        public int? PreparedBy { get; set; }

        public DateTime? PreparedOn { get; set; }

        public int? ApprovedBy { get; set; }

        public DateTime? ApprovedOn { get; set; }

        public int? VersionNo { get; set; } = 1;

        public char? IsFinal { get; set; } = 'N';

        public DateTime? CreatedOn { get; set; }

        public virtual MeetingOccurrence? MeetingOccurrence { get; set; }
    }
}
