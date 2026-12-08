namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed record AttendanceReportResponse(long MeetingOccurrenceId, string MeetingCode, string MeetingTitle,
    string StatusName, bool CanReviewAll, DateTime AsOf, bool Provisional, AttendanceReportTotals Totals,
    List<AttendanceReportCount> OriginalStatuses, List<AttendanceReportCount> ReviewedStatuses, List<AttendanceReportPerson> People){ public long? FacilityId {get;init;} public string? FacilityPath {get;init;} }
public sealed record AttendanceReportTotals(int People, int Assigned, int RecordedPeople, int NotRecordedPeople,
    int OriginalRecords, int RoomVisits, int OpenVisits, int DuplicatePeople, int ReviewedPeople, int UnreviewedPeople,
    int WithdrawnPeople, int ChangedEvidencePeople);
public sealed record AttendanceReportCount(string StatusName, int Count);
public sealed record AttendanceReportPerson(int EmployeeId, string EmployeeName, string EmployeeCode, bool EmployeeActive,
    string? RoleName, string Assignment, bool IsRequired, int OriginalRecordCount, List<string> OriginalStatuses,
    int? OriginalDurationMinutes, int RoomVisits, int OpenVisits, bool DuplicateRecords, string ReviewState,
    int? ReviewRevision, string? LastReviewedStatus, int? LastReviewedDurationMinutes, string? ReviewReason,
    string? ReviewedByName, DateTime? ReviewedOn);
