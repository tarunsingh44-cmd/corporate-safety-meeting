using CorporateSafetyMeeting.API.DTOs.Responses;

namespace CorporateSafetyMeeting.API.Services.Interfaces;

public interface IMeetingLookupService
{
    Task<List<RecurrenceFrequencyLookupResponse>> GetRecurrenceFrequenciesAsync();
    Task<List<EmployeeLookupResponse>> GetEmployeesAsync(long? facilityId=null,bool includeDescendants=true);
    Task<List<NamedMeetingLookupResponse>> GetParticipantRolesAsync();
    Task<List<NamedMeetingLookupResponse>> GetInvitationStatusesAsync();
    Task<List<NamedMeetingLookupResponse>> GetAttendanceStatusesAsync();
}
