using System.ComponentModel.DataAnnotations;

namespace CorporateSafetyMeeting.API.DTOs.Requests;

public class SaveEmployeeRequest
{
    private long? primaryFacilityId;
    [Range(typeof(long), "1", "9223372036854775807")]
    public long? PrimaryFacilityId { get => primaryFacilityId; set { primaryFacilityId=value; PrimaryFacilityIdSpecified=true; } }
    [System.Text.Json.Serialization.JsonIgnore] public bool PrimaryFacilityIdSpecified { get; private set; }
    public long? FacilityVersion { get; set; }
    public bool KeepPreviousFacility { get; set; }
    private string name = "", code = "", email = "";
    [Required, StringLength(100)] public string EmployeeName { get => name; set => name = value?.Trim() ?? ""; }
    [Required, StringLength(50), RegularExpression("[a-zA-Z0-9][a-zA-Z0-9._-]{0,49}")]
    public string EmployeeCode { get => code; set => code = value?.Trim() ?? ""; }
    [Required, StringLength(255), EmailAddress] public string Email { get => email; set => email = value?.Trim() ?? ""; }
    [StringLength(20)] public string? PhoneNumber { get; set; }
    [StringLength(100)] public string? Department { get; set; }
    [StringLength(100)] public string? Designation { get; set; }
    [StringLength(100)] public string? Plant { get; set; }
    [StringLength(100)] public string? ReportingManager { get; set; }
}

public sealed class UpdateEmployeeRequest : SaveEmployeeRequest
{
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
}

public sealed class ChangeEmployeeStatusRequest
{
    [Required, RegularExpression("[0-9]{1,20}")] public string Version { get; set; } = "";
}
