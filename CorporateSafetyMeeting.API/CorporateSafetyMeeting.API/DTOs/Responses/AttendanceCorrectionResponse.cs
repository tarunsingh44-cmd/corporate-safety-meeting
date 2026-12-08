namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed record AttendanceCorrectionResponse(long Id, int Revision, string Version, string State,
    int AttendanceStatusId, string StatusName, int? DurationMinutes, string Reason,
    string ChangedByName, DateTime ChangedOn, bool SourceChanged);
public sealed record AttendanceCorrectionStatus(int AttendanceStatusId, string StatusName);
public sealed record AttendanceCorrectionHistory(long Id, int Revision, string State, string StatusName,
    int? DurationMinutes, string Reason, string ChangedByName, DateTime ChangedOn);
public sealed record AttendanceCorrectionHistoryPage(List<AttendanceCorrectionHistory> Items, long? NextBeforeId);
