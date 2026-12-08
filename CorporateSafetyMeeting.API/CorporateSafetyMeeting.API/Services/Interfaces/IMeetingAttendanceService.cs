using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;

namespace CorporateSafetyMeeting.API.Services.Interfaces
{
    public interface IMeetingAttendanceService
    {
        Task<List<MeetingAttendanceResponse>> GetAllAsync();

        Task<MeetingAttendanceResponse?> GetByIdAsync(long id);

        Task<MeetingAttendanceResponse> CreateAsync(CreateMeetingAttendanceRequest request);

        Task<bool> UpdateAsync(long id, CreateMeetingAttendanceRequest request);

        Task<bool> DeleteAsync(long id);
        Task<MeetingAttendanceResponse> MarkAttendanceAsync(MarkAttendanceRequest request);

        Task<bool> LeaveMeetingAsync(long meetingOccurrenceId, int employeeId);

        Task<List<MeetingAttendanceResponse>> GetByOccurrenceAsync(long meetingOccurrenceId);

        Task<AttendanceSummaryResponse> GetAttendanceSummaryAsync(long meetingOccurrenceId);
    }
}