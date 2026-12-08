using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class AgendaStatusMaster
    {
        [Key]
        public int AgendaStatusId { get; set; }

        public string StatusName { get; set; } = string.Empty;

        public string? Description { get; set; }

        public char IsDeleted { get; set; }

        public DateTime CreatedOn { get; set; }
    }
}