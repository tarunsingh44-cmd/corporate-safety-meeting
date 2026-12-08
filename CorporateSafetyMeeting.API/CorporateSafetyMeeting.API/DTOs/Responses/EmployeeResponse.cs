namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed class EmployeeResponse
{
    public long? PrimaryFacilityId { get; set; }
    [System.ComponentModel.DataAnnotations.Schema.NotMapped] public string? PrimaryFacilityPath { get; set; }
    public long[] FacilityIds { get; set; } = [];
    public long FacilityVersion { get; set; }
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = "";
    public string EmployeeCode { get; set; } = "";
    public string Email { get; set; } = "";
    public string? PhoneNumber { get; set; }
    public string? Department { get; set; }
    public string? Designation { get; set; }
    public string? Plant { get; set; }
    public string? ReportingManager { get; set; }
    public bool IsActive { get; set; }
    public string Version { get; set; } = "";
    public int? AccountId { get; set; }
    public string? Username { get; set; }
    public string? AccountRole { get; set; }
    public bool? AccountEnabled { get; set; }
    public bool? MustChangePassword { get; set; }
    public bool IsOwner { get; set; }
}
