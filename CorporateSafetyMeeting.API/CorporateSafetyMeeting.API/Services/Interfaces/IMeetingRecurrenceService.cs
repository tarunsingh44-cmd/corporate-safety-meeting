using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;

namespace CorporateSafetyMeeting.API.Services.Interfaces
{
    public interface IMeetingRecurrenceService
    {
        Task<List<MeetingRecurrenceResponse>> GetAllAsync();

        Task<MeetingRecurrenceResponse?> GetByIdAsync(long id);

        Task<MeetingRecurrenceResponse> CreateAsync(CreateMeetingRecurrenceRequest request);

        Task<bool> UpdateAsync(long id, CreateMeetingRecurrenceRequest request);

        Task<bool> DeleteAsync(long id);
    }
}