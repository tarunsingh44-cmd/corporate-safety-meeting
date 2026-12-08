using CorporateSafetyMeeting.API.Auth;
namespace CorporateSafetyMeeting.API.DTOs.Requests
{
    using System.ComponentModel.DataAnnotations;
    using System.Text.Json.Serialization;

    public class CreateMeetingScheduleRequest : IValidatableObject, ISeriesScopedRequest
    {
        [Range(typeof(long), "1", "9223372036854775807", ErrorMessage = "Select a valid meeting series.")]
        public long MeetingSeriesId { get; set; }

        [JsonRequired]
        public DateOnly StartDate { get; set; }

        [JsonRequired]
        public TimeOnly StartTime { get; set; }

        [JsonRequired]
        public TimeOnly EndTime { get; set; }

        [StringLength(100)]
        public string? TimeZone { get; set; }

        [StringLength(250)]
        public string? PhysicalLocation { get; set; }

        [RegularExpression("^[YN]$", ErrorMessage = "OnlineMeetingEnabled must be Y or N.")]
        public char OnlineMeetingEnabled { get; set; } = 'N';

        [JsonIgnore]
        public string EffectiveTimeZone => string.IsNullOrWhiteSpace(TimeZone) ? "Asia/Kolkata" : TimeZone.Trim();

        public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
        {
            if (EndTime <= StartTime)
                yield return new ValidationResult("End time must be later than start time on the same day.", [nameof(EndTime)]);
            if (!IsValidTimeZone(EffectiveTimeZone))
                yield return new ValidationResult("Enter a valid IANA time zone, such as Asia/Kolkata or UTC.", [nameof(TimeZone)]);
        }

        private static bool IsValidTimeZone(string zone)
        {
            if (zone != "UTC" && !TimeZoneInfo.TryConvertIanaIdToWindowsId(zone, out _)) return false;
            try { TimeZoneInfo.FindSystemTimeZoneById(zone); return true; }
            catch (TimeZoneNotFoundException) { return false; }
            catch (InvalidTimeZoneException) { return false; }
        }
    }
}
