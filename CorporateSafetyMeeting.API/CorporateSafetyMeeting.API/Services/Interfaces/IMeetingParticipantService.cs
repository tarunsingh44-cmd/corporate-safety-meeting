using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;

namespace CorporateSafetyMeeting.API.Services.Interfaces
{
    public interface IMeetingParticipantService
    {
        Task<List<MeetingParticipantResponse>> GetAllAsync();

        Task<MeetingParticipantResponse?> GetByIdAsync(long id);

        Task<List<MeetingParticipantResponse>> GetByOccurrenceIdAsync(
            long meetingOccurrenceId, bool includeRemoved = false);

        Task<MeetingParticipantResponse> CreateAsync(
            CreateMeetingParticipantRequest request);

        Task<bool> UpdateAsync(
            long id,
            CreateMeetingParticipantRequest request);

        Task<bool> DeleteAsync(long id, int deletedBy);

        Task<MeetingParticipantResponse?> RestoreAsync(long id, int modifiedBy);
    }
}
