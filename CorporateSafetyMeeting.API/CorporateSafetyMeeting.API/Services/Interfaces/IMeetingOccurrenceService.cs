using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;

namespace CorporateSafetyMeeting.API.Services.Interfaces
{
    public interface IMeetingOccurrenceService
    {
        Task<List<MeetingOccurrenceResponse>> GetAllAsync();
        Task<MeetingOverviewPage> OverviewAsync(DTOs.Requests.MeetingOverviewQuery query);

        Task<MeetingOccurrenceResponse?> GetByIdAsync(long id);

        Task<MeetingOccurrenceResponse> CreateAsync(CreateMeetingOccurrenceRequest request);

        Task<bool> UpdateAsync(long id, CreateMeetingOccurrenceRequest request);

        Task<bool> DeleteAsync(long id);
        Task<int> GenerateOccurrencesAsync(long meetingSeriesId, int createdBy, long? meetingScheduleId = null);
        Task<int> GenerateCoreAsync(long meetingSeriesId, int createdBy, long? meetingScheduleId = null);
        Task<int> ApplyScheduleChangeAsync(CorporateSafetyMeeting.API.Models.MeetingSchedule before, CorporateSafetyMeeting.API.Models.MeetingSchedule after, int actor);
        Task<bool> StartMeetingAsync(StartMeetingRequest request, int actor);
        Task<bool> EndMeetingAsync(EndMeetingRequest request, int actor);
        Task<bool> AutoEndAsync(long id, TimeSpan grace);
        Task<bool> CancelMeetingAsync(CancelMeetingRequest request, int actor);
        Task<bool> RescheduleMeetingAsync(RescheduleMeetingRequest request, int actor);
        Task<List<MeetingLifecycleEvent>?> GetHistoryAsync(long id);
    }
}
