using CorporateSafetyMeeting.API.Auth;
using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    public class CancelMeetingRequest : IOccurrenceScopedRequest
    {
        [Range(typeof(long), "1", "9223372036854775807")]
        public long MeetingOccurrenceId { get; set; }

        public int CancelledBy { get; set; }

        [Required, StringLength(500)]
        public string CancellationReason { get; set; } = string.Empty;
    }
}