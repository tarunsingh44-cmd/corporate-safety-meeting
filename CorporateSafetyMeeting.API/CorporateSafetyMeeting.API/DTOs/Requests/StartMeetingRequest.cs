using CorporateSafetyMeeting.API.Auth;
using System.ComponentModel.DataAnnotations;
namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    public class StartMeetingRequest : IOccurrenceScopedRequest
    {
        [Range(typeof(long), "1", "9223372036854775807")]
        public long MeetingOccurrenceId { get; set; }
        // Organizers and hosts may start a meeting.
        string IOccurrenceScopedRequest.AccessOperation => "start";
    }
}