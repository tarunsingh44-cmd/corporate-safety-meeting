using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class RecurrenceFrequencyMaster
    {
        [Key]
        public int RecurrenceFrequencyId { get; set; }

        public string FrequencyName { get; set; } = string.Empty;

        public string? Description { get; set; }

        public char IsDeleted { get; set; } = 'N';

        public DateTime CreatedOn { get; set; }
    }
}