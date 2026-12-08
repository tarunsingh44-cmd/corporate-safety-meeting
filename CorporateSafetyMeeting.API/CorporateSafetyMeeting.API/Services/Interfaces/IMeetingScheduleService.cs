using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;

namespace CorporateSafetyMeeting.API.Services.Interfaces
{
    public interface IMeetingScheduleService
    {
        Task<List<MeetingScheduleResponse>> GetAllAsync(bool includeInactive = false);

        // Null when not found; false when it was already active.
        Task<bool?> RestoreAsync(long id);

        Task<MeetingScheduleResponse?> GetByIdAsync(long id);

        Task<MeetingScheduleResponse> CreateAsync(CreateMeetingScheduleRequest request);

        // Null when not found; otherwise how many upcoming meetings moved with the schedule.
        Task<int?> UpdateAsync(long id, CreateMeetingScheduleRequest request);

        Task<bool> DeleteAsync(long id);
    }
}