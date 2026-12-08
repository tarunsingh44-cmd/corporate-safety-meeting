using System.Globalization;
using System.Text;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.DTOs.Responses;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// Both previews and exports use the review service's permission-scoped repeatable-read snapshot.
// No separate summary queries, write tokens, private legacy notes or room session identifiers escape it.
public sealed class AttendanceReportService(MeetingAttendanceReviewService review)
{
    public async Task<AttendanceReportResponse> GetAsync(long id) => Report(await review.GetAsync(id));
    private static string State(AttendanceReviewPerson person) => person.Correction is null ? "Not reviewed" :
        person.Correction.State == "Withdrawn" ? "Withdrawn" : person.Correction.SourceChanged ? "Evidence changed" : "Reviewed";
    private static AttendanceReportResponse Report(AttendanceReviewResponse source)
    {
        var people = source.People.Select(p => new AttendanceReportPerson(p.EmployeeId, p.EmployeeName, p.EmployeeCode, p.EmployeeActive,
            p.RoleName, p.Assignment, p.IsRequired, p.Records.Count, p.Records.Select(r => r.StatusName).Distinct().OrderBy(x => x, StringComparer.Ordinal).ToList(),
            // Never add duplicate records or imply a zero duration for a missing/unknown record.
            p.Records.Count == 1 ? p.Records[0].DurationMinutes : null, p.Records.Sum(r => r.Visits.Count), p.Records.Sum(r => r.Visits.Count(v => v.LeftOn is null)),
            p.NeedsReview, State(p), p.Correction?.Revision, p.Correction?.StatusName, p.Correction?.DurationMinutes,
            p.Correction?.Reason, p.Correction?.ChangedByName, p.Correction?.ChangedOn)).ToList();
        var original = source.People.SelectMany(p => p.Records).GroupBy(r => r.StatusName)
            .OrderBy(g => g.Key, StringComparer.Ordinal).Select(g => new AttendanceReportCount(g.Key, g.Count())).ToList();
        var approved = people.Where(p => p.ReviewState == "Reviewed").GroupBy(p => p.LastReviewedStatus!)
            .OrderBy(g => g.Key, StringComparer.Ordinal).Select(g => new AttendanceReportCount(g.Key, g.Count())).ToList();
        var totals = new AttendanceReportTotals(people.Count, source.Summary.Assigned, source.Summary.Recorded, source.Summary.NotRecorded,
            people.Sum(p => p.OriginalRecordCount), people.Sum(p => p.RoomVisits), source.Summary.OpenVisits, source.Summary.NeedsReview,
            source.ReviewedCount, people.Count(p => p.ReviewState == "Not reviewed"), people.Count(p => p.ReviewState == "Withdrawn"),
            people.Count(p => p.ReviewState == "Evidence changed"));
        return new(source.MeetingOccurrenceId, source.MeetingCode, source.MeetingTitle, source.StatusName, source.CanReviewAll,
            source.AsOf, source.StatusName is not ("Completed" or "Closed") || totals.OpenVisits > 0, totals, original, approved, people) {FacilityId=source.FacilityId,FacilityPath=source.FacilityPath};
    }

    public async Task<AttendanceCsv> ExportAsync(long id, string kind)
    {
        if (kind is not ("people" or "records" or "visits")) throw new MeetingAccessException(404);
        var source = await review.GetAsync(id);
        var report = Report(source);
        var csv = new StringBuilder("\uFEFF"); // UTF-8 BOM for spreadsheet names in any language.
        string[] metadata = ["Meeting occurrence ID", "Meeting code", "Meeting title", "Meeting status", "Scope", "Snapshot UTC", "Provisional snapshot"];
        object?[] prefix = [id, source.MeetingCode, source.MeetingTitle, source.StatusName, source.CanReviewAll ? "Meeting" : "Personal", Utc(source.AsOf), report.Provisional ? "Yes" : "No"];
        string[] personHeaders = ["Employee ID", "Employee name", "Employee code", "Employee active", "Assignment", "Role", "Required"];
        object?[] Identity(AttendanceReviewPerson p) => [p.EmployeeId, p.EmployeeName, p.EmployeeCode, p.EmployeeActive ? "Yes" : "No", p.Assignment, p.RoleName, p.IsRequired ? "Yes" : "No"];
        void Header(params string[] fields) => Line(csv, [.. metadata, .. personHeaders, .. fields, "Facility ID", "Recorded facility"]);
        void Row(AttendanceReviewPerson p, params object?[] fields) => Line(csv, [.. prefix, .. Identity(p), .. fields, source.FacilityId, source.FacilityPath]);
        if (kind == "people")
        {
            Header("Original record count", "Original statuses", "Original minutes (single record only)", "Room visit count", "Open visit count", "Duplicate original records",
                "Review state", "Review usable", "Last review revision", "Last reviewed status", "Last reviewed minutes", "Last review reason", "Last reviewer", "Last review UTC");
            var originals = source.People.ToDictionary(p => p.EmployeeId);
            foreach (var p in report.People) Row(originals[p.EmployeeId], p.OriginalRecordCount, string.Join(" | ", p.OriginalStatuses), p.OriginalDurationMinutes,
                p.RoomVisits, p.OpenVisits, p.DuplicateRecords ? "Yes" : "No", p.ReviewState, p.ReviewState == "Reviewed" ? "Yes" : "No",
                p.ReviewRevision, p.LastReviewedStatus, p.LastReviewedDurationMinutes, p.ReviewReason, p.ReviewedByName, Utc(p.ReviewedOn));
        }
        else if (kind == "records")
        {
            Header("Attendance record ID", "Original status", "Source", "Join time (stored clock)", "Leave time (stored clock)",
                "Original minutes", "Room visit count", "Duplicate original records");
            foreach (var p in source.People) foreach (var r in p.Records)
                Row(p, r.MeetingAttendanceId, r.StatusName, r.Source, Clock(r.JoinTime), Clock(r.LeaveTime), r.DurationMinutes, r.Visits.Count, p.NeedsReview ? "Yes" : "No");
        }
        else
        {
            Header("Attendance record ID", "Visit number within record", "Joined UTC", "Left UTC", "Last verified UTC", "Recorded seconds", "Visit state", "Close reason");
            foreach (var p in source.People) foreach (var r in p.Records) for (var i = 0; i < r.Visits.Count; i++)
            {
                var v = r.Visits[i];
                Row(p, r.MeetingAttendanceId, i + 1, Utc(v.JoinedOn), Utc(v.LeftOn), Utc(v.LastSeenOn), v.DurationSeconds, v.LeftOn is null ? "Open" : "Closed", v.CloseReason);
            }
        }
        var filename = $"attendance-{id}-{(source.CanReviewAll ? "meeting" : "personal")}-{kind}-{source.AsOf:yyyyMMdd-HHmmss}.csv";
        return new(Encoding.UTF8.GetBytes(csv.ToString()), filename);
    }
    private static string? Clock(DateTime? value) => value?.ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff", CultureInfo.InvariantCulture);
    private static string? Utc(DateTime? value) => value.HasValue ? Clock(value) + "Z" : null;
    private static void Line(StringBuilder csv, object?[] fields) => csv.AppendJoin(',', fields.Select(Cell)).Append("\r\n");
    private static string Cell(object? value)
    {
        var text = Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
        // RFC 4180 quoting alone does not stop spreadsheet formulas. Mark dangerous text as text,
        // including whitespace/control/format prefixes and full-width formula initiators.
        // These are human-facing exports; the protective apostrophe is intentionally part of the data.
        if (value is string && text.Length > 0)
        {
            var first = 0;
            while (first < text.Length && (char.IsWhiteSpace(text[first]) || char.IsControl(text[first]) || char.GetUnicodeCategory(text[first]) == UnicodeCategory.Format)) first++;
            if (char.IsControl(text[0]) || first < text.Length && "=+-@＝＋－＠".Contains(text[first])) text = "'" + text;
        }
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }
}
public sealed record AttendanceCsv(byte[] Bytes, string Filename);
