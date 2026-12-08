using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class ActionItemStatusMaster
    {
        [Key]
        public int ActionItemStatusId { get; set; }

        public string StatusName { get; set; } = string.Empty;

        public string? Description { get; set; }

        public int? SortOrder { get; set; }

        public char IsDeleted { get; set; }

        public DateTime CreatedOn { get; set; }
    }
}