using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.DTOs.Requests;

public sealed class RollCallRequest
{
    [Required, MinLength(1), MaxLength(1000)] public List<RollCallEntry> Entries { get; set; } = [];
}

public sealed class RollCallEntry
{
    [Range(1, int.MaxValue)] public int EmployeeId { get; set; }
    [Required, RegularExpression("^(Present|Late|Absent|Excused)$", ErrorMessage = "Status must be Present, Late, Absent or Excused.")]
    public string Status { get; set; } = "";
}

public sealed class ReviewManyRequest
{
    [Required, StringLength(500)] public string Reason { get; set; } = "";
    public bool Confirmed { get; set; }
    [Required, MinLength(1), MaxLength(1000)] public List<ReviewManyEntry> Entries { get; set; } = [];
}

public sealed class ReviewManyEntry
{
    [Range(1, int.MaxValue)] public int EmployeeId { get; set; }
    [StringLength(20)] public string? Version { get; set; }
    [Required, RegularExpression("^[A-F0-9]{64}$")] public string SourceToken { get; set; } = "";
    [Range(1, int.MaxValue)] public int AttendanceStatusId { get; set; }
    [Range(0, int.MaxValue)] public int? DurationMinutes { get; set; }
}
