using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.DTOs.Requests;

public sealed class RestoreMeetingParticipantRequest
{
    [Range(1, int.MaxValue)]
    public int ModifiedBy { get; set; }
}
