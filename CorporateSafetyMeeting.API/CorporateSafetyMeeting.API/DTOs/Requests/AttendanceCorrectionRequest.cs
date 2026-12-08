using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.DTOs.Requests;

public sealed class AttendanceCorrectionRequest
{
    [StringLength(20)] public string? Version { get; set; }
    [Required, RegularExpression("^[A-F0-9]{64}$")] public string SourceToken { get; set; } = "";
    [Required, StringLength(500)] public string Reason { get; set; } = "";
    public bool Confirmed { get; set; }
    [Range(1, int.MaxValue)] public int? AttendanceStatusId { get; set; }
    [Range(0, int.MaxValue)] public int? DurationMinutes { get; set; }
}
