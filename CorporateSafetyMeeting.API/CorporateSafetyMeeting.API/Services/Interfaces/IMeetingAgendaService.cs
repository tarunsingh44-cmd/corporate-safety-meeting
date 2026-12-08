using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
namespace CorporateSafetyMeeting.API.Services.Interfaces;
public interface IMeetingAgendaService
{
    Task<List<MeetingAgendaResponse>> GetAllAsync();
    Task<MeetingAgendaResponse?> GetByIdAsync(long id);
    Task<MeetingAgendaPage> GetOccurrenceAsync(long id);
    Task<MeetingAgendaResponse> CreateAsync(CreateMeetingAgendaRequest request);
    Task<MeetingAgendaResponse?> UpdateAsync(long id, UpdateMeetingAgendaRequest request);
    Task<MeetingAgendaResponse?> RemoveAsync(long id, RemoveMeetingAgendaRequest request);
    Task<MeetingAgendaResponse?> RestoreAsync(long id, AgendaVersionRequest request);
    Task ReorderAsync(long occurrenceId, ReorderMeetingAgendaRequest request);
    Task<MeetingAgendaResponse?> ProgressAsync(long id, AgendaProgressRequest request);
    Task<AgendaProgressHistoryPage> ProgressHistoryAsync(long id, long? beforeId);
}
