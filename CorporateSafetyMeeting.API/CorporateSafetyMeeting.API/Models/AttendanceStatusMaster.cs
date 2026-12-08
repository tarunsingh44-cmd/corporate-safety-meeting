using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.Models
{
    public class AttendanceStatusMaster
    {
        [Key]
        public int AttendanceStatusId { get; set; }

        public string StatusName { get; set; } = string.Empty;

        public string? Description { get; set; }

        public char IsDeleted { get; set; } = 'N';

        public DateTime CreatedOn { get; set; }

        public DateTime? ModifiedOn { get; set; }
    }
}