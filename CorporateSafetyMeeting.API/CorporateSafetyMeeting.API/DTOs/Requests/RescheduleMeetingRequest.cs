using CorporateSafetyMeeting.API.Auth;
using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    public class RescheduleMeetingRequest : IOccurrenceScopedRequest
    {
        [Range(typeof(long), "1", "9223372036854775807")]
        public long MeetingOccurrenceId { get; set; }

        public DateTime ScheduledStartDateTime { get; set; }

        public DateTime ScheduledEndDateTime { get; set; }

        private string? physicalLocation;
        [StringLength(300)]
        public string? PhysicalLocation { get => physicalLocation; set { physicalLocation = value; PhysicalLocationSpecified = true; } }
        [System.Text.Json.Serialization.JsonIgnore]
        public bool PhysicalLocationSpecified { get; private set; }
    }
}