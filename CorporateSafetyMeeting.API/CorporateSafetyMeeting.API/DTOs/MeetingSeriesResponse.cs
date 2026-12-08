namespace CorporateSafetyMeeting.API.DTOs.Responses
{
    public class MeetingSeriesResponse
    {
        public long MeetingSeriesId { get; set; }

        public string MeetingCodePrefix { get; set; } = string.Empty;

        public string Title { get; set; } = string.Empty;

        public int MeetingTypeId { get; set; }

        public int MeetingModeId { get; set; }

        public long? MeetingTemplateId { get; set; }
        public long? FacilityId { get; set; }
        public string? FacilityPath { get; set; }
        public bool FacilityActive { get; set; }
        public long FacilityVersion { get; set; }
        public string Version { get; set; } = "";
        public string? Department { get; set; }
        public string? Description { get; set; }

        public char IsRecurring { get; set; }

        public char IsActive { get; set; }
    }
}
