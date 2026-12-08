using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
namespace CorporateSafetyMeeting.API.Services.Interfaces;
public interface IMeetingMinutesService
{
    Task<List<MeetingMinutesResponse>> GetAllAsync();
    Task<MeetingMinutesResponse?> GetByIdAsync(long id);
    Task<MeetingMinutesPage> GetOccurrenceAsync(long id);
    Task<MeetingMinutesResponse> CreateAsync(CreateMeetingMinutesRequest request);
    Task<MeetingMinutesResponse?> UpdateAsync(long id, UpdateMeetingMinutesRequest request);
    Task<MeetingMinutesResponse?> FinalizeAsync(long id, MinutesVersionRequest request);
    Task<MeetingMinutesResponse?> ReopenAsync(long id, ReopenMeetingMinutesRequest request);
    Task RejectDeleteAsync(long id);
    Task<MinutesHistoryPage> HistoryAsync(long occurrenceId, long? beforeId);
    Task<MinutesHistoryDetail?> RevisionAsync(long auditId);
}
