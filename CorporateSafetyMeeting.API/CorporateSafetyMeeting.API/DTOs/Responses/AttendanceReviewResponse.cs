namespace CorporateSafetyMeeting.API.DTOs.Responses;

public sealed record AttendanceReviewResponse(long MeetingOccurrenceId, string MeetingCode, string MeetingTitle,
    string StatusName, bool CanReviewAll, DateTime AsOf, AttendanceReviewSummary Summary, List<AttendanceReviewPerson> People,
    bool CanCorrect, string CorrectionMessage, int MaxDurationMinutes, int ReviewedCount, List<AttendanceCorrectionStatus> CorrectionStatuses){ public long? FacilityId {get;init;} public string? FacilityPath {get;init;} }

public sealed record AttendanceReviewSummary(int Assigned, int Recorded, int NotRecorded, int OpenVisits, int NeedsReview);

public sealed record AttendanceReviewPerson(int EmployeeId, string EmployeeName, string EmployeeCode, bool EmployeeActive,
    string? RoleName, string Assignment, bool IsRequired, bool IsYou, bool NeedsReview, List<AttendanceReviewRecord> Records,
    AttendanceCorrectionResponse? Correction, string? SourceToken);

public sealed record AttendanceReviewRecord(long MeetingAttendanceId, int EmployeeId, int AttendanceStatusId, string StatusName,
    string Source, DateTime? JoinTime, DateTime? LeaveTime, int? DurationMinutes, List<AttendanceReviewVisit> Visits);

public sealed record AttendanceReviewVisit(long MeetingAttendanceId, DateTime JoinedOn, DateTime? LeftOn,
    DateTime LastSeenOn, string? CloseReason, int DurationSeconds);
