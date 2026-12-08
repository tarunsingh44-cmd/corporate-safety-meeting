using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;

namespace CorporateSafetyMeeting.API.Services.Interfaces
{
    public interface IMeetingSeriesService
    {
        Task<MeetingSeriesResponse> CreateAsync(CreateMeetingSeriesRequest request);

        Task<List<MeetingSeriesResponse>> GetAllAsync(bool includeInactive = false);

        // Null when not found; false when it was already active.
        Task<bool?> RestoreAsync(long id);

        Task<MeetingSeriesResponse?> GetByIdAsync(long id);

        Task<bool> UpdateAsync(long id, CreateMeetingSeriesRequest request);

        //Task<ApiResponse<List<MeetingSeriesResponse>>> GetAllAsync();

        Task<bool> DeleteAsync(long id);
    }
}