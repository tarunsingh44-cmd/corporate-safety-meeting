namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    using System.ComponentModel.DataAnnotations;
    using System.Text.Json.Serialization;

    public class CreateMeetingSeriesRequest
    {
        [Required, StringLength(20)]
        public string MeetingCodePrefix { get; set; } = string.Empty;

        [Required, StringLength(300)]
        public string Title { get; set; } = string.Empty;

        [Range(1, int.MaxValue)]
        public int MeetingTypeId { get; set; }

        private long? _meetingTemplateId;
        private string? _department;
        private string? _description;
        private long? _facilityId;
        [Range(typeof(long), "1", "9223372036854775807")]
        public long? FacilityId { get => _facilityId; set { _facilityId=value; FacilityIdSpecified=true; } }
        public long? FacilityVersion { get; set; }
        [RegularExpression("[0-9]{1,20}")] public string? Version { get; set; }
        [JsonIgnore] public bool FacilityIdSpecified { get; private set; }

        // Omitted fields preserve metadata on update; explicit null clears it.
        [Range(typeof(long), "1", "9223372036854775807")]
        public long? MeetingTemplateId
        {
            get => _meetingTemplateId;
            set { _meetingTemplateId = value; MeetingTemplateIdSpecified = true; }
        }

        [StringLength(100)]
        public string? Department
        {
            get => _department;
            set { _department = value; DepartmentSpecified = true; }
        }

        [Range(1, int.MaxValue)]
        public int MeetingModeId { get; set; }

        public string? Description
        {
            get => _description;
            set { _description = value; DescriptionSpecified = true; }
        }

        [JsonRequired]
        [RegularExpression("^[YN]$", ErrorMessage = "IsRecurring must be Y or N.")]
        public char IsRecurring { get; set; }

        [Range(1, int.MaxValue)]
        public int CreatedBy { get; set; }

        [JsonRequired]
        [RegularExpression("^[YN]$", ErrorMessage = "IsActive must be Y or N.")]
        public char IsActive { get; set; }

        [JsonIgnore] public bool MeetingTemplateIdSpecified { get; private set; }
        [JsonIgnore] public bool DepartmentSpecified { get; private set; }
        [JsonIgnore] public bool DescriptionSpecified { get; private set; }
    }
}
