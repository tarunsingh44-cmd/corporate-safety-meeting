using System.Data;
using System.Globalization;
using System.Net;
using System.Text;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class MeetingReportService(ApplicationDbContext db, IMeetingMinutesService minutes, IMeetingActionItemService actions)
{
    public async Task<MeetingReport> GetAsync(long id)
    {
        // Child services participate in this snapshot and enforce their existing read/draft permissions.
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
        var notes = await minutes.GetOccurrenceAsync(id);
        var work = await actions.GetOccurrenceAsync(id);
        var meeting = await db.MeetingOccurrences.AsNoTracking().SingleAsync(x => x.MeetingOccurrenceId == id);
        var agenda = await db.MeetingAgendas.AsNoTracking().Where(x => x.MeetingOccurrenceId == id && x.IsDeleted == 'N')
            .OrderBy(x => x.SequenceNo).ThenBy(x => x.MeetingAgendaId)
            .Select(x => new ReportTopic(x.SequenceNo, x.AgendaTitle, x.AgendaStatus!.StatusName)).ToListAsync();
        var m = notes.Minutes;
        var report = new MeetingReport(id, notes.MeetingCode, notes.MeetingTitle, notes.StatusName, DateTime.UtcNow,
            meeting.ScheduledStartDateTime, meeting.ScheduledEndDateTime, meeting.PhysicalLocation,
            notes.CanManage ? "Organizer" : "Participant", notes.Message,
            m is null ? null : new ReportMinutes(m.VersionNo, m.IsFinal == 'Y' && m.ApprovedBy.HasValue && m.ApprovedOn.HasValue,
                m.Summary, m.Discussion, m.Decision, m.Conclusion, m.PreparedByName, m.PreparedOn, m.ApprovedByName, m.ApprovedOn),
            agenda, work.AsOfDate, work.Items.Select(v => new ReportAction(v.Item.MeetingActionItemId, v.Item.ActionDescription,
                v.Item.AssignedToName, v.Item.TargetDate, v.Item.PriorityName, v.Item.StatusName, v.IsOverdue, v.Item.AgendaTitle,
                v.Item.ClosedByName, v.Item.ClosedOn)).ToList()) { FacilityId=meeting.FacilityId,FacilityPath=meeting.FacilityPath };
        await transaction.CommitAsync();
        return report;
    }
    public async Task<MeetingReportFile> ExportAsync(long id, string kind)
    {
        if (kind is not ("minutes.html" or "summary.html" or "actions.csv")) throw new MeetingAccessException(404);
        var report = await GetAsync(id);
        if (kind == "minutes.html" && report.Minutes is null) throw new MeetingAccessException(404);
        var filename = $"meeting-{id}-{report.AsOf:yyyyMMdd-HHmmss}-{kind}";
        if (kind == "actions.csv")
        {
            var rows = new List<object?[]> { new object?[] { "Meeting ID", "Meeting code", "Meeting title", "Meeting status", "Snapshot UTC", "Due date compared to UTC date",
                "Action ID", "Description", "Owner", "Due date", "Priority", "Status", "Overdue", "Agenda topic", "Closed by", "Closed UTC", "Facility ID", "Recorded facility" } };
            foreach (var a in report.Actions) rows.Add([id, report.MeetingCode, report.MeetingTitle, report.StatusName, Utc(report.AsOf),
                report.AsOfDate.ToString("yyyy-MM-dd"), a.Id, a.Description, a.Owner, a.DueDate?.ToString("yyyy-MM-dd"),
                a.Priority, a.Status, a.Overdue ? "Yes" : "No", a.Agenda, a.ClosedBy, Utc(a.ClosedOn), report.FacilityId, report.FacilityPath]);
            return new(ReportCsv.Write(rows), "text/csv; charset=utf-8", filename);
        }
        return new(Encoding.UTF8.GetBytes(Html(report, kind == "summary.html")), "text/html; charset=utf-8", filename);
    }
    private static string E(string? value) => WebUtility.HtmlEncode(value ?? "Not recorded");
    private static string? Utc(DateTime? value) => value?.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
    private static string Html(MeetingReport r, bool summary)
    {
        var s = new StringBuilder("<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\"><title>");
        s.Append(E(r.MeetingTitle)).Append("</title><style>body{font:16px/1.6 system-ui,sans-serif;color:#203249;max-width:1000px;margin:40px auto;padding:0 24px}h1{line-height:1.2}h2{border-bottom:1px solid #ccc;padding-top:20px}p,td{white-space:pre-wrap;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:8px;text-align:left;vertical-align:top}.notice{background:#eef4f2;padding:12px}@media print{body{margin:0;max-width:none}thead{display:table-header-group}tr{break-inside:avoid}h2{break-after:avoid}}@page{margin:16mm}</style></head><body><p>SafetyMeet / ");
        s.Append(summary ? "Meeting summary" : "Minutes").Append("</p><h1>").Append(E(r.MeetingTitle)).Append("</h1><p>")
            .Append(E(r.MeetingCode)).Append(" | ").Append(E(r.StatusName)).Append("</p><p>Scheduled: ")
            .Append(r.ScheduledStart.ToString("yyyy-MM-dd HH:mm")).Append(" to ").Append(r.ScheduledEnd.ToString("yyyy-MM-dd HH:mm"))
            .Append(" (original local clock)<br>Location: ").Append(E(r.Location)).Append("<br>Recorded facility: ").Append(E(r.FacilityPath)).Append("</p><p>Snapshot: ").Append(E(Utc(r.AsOf))).Append(" | Access: ").Append(E(r.Scope))
            .Append("</p><p class=\"notice\">This is a saved snapshot. Re-download for current information. Use your browser's Print command to print or save as PDF.</p><h2>Minutes &amp; decisions</h2>");
        if (r.Minutes is { } m)
        {
            s.Append("<p class=\"notice\">").Append(m.Final ? "Approved and finalized" : "DRAFT - not approved for circulation").Append(" | Revision ").Append(m.Revision).Append("</p>");
            foreach (var (label, value) in new[] { ("Summary", m.Summary), ("Discussion", m.Discussion), ("Decisions", m.Decision), ("Conclusion", m.Conclusion) })
                s.Append("<h3>").Append(label).Append("</h3><p>").Append(E(value)).Append("</p>");
            s.Append("<p>Prepared by ").Append(E(m.PreparedBy)).Append(" | ").Append(E(Utc(m.PreparedOn)))
                .Append("<br>Approved by ").Append(E(m.ApprovedBy)).Append(" | ").Append(E(Utc(m.ApprovedOn))).Append("</p>");
        }
        else s.Append("<p>Finalized minutes are not available to you yet.</p>");
        if (summary)
        {
            s.Append("<h2>Agenda</h2><ol>");
            foreach (var t in r.Agenda) s.Append("<li>").Append(E(t.Title)).Append(" - ").Append(E(t.Status)).Append("</li>");
            s.Append("</ol><h2>Action items</h2><p>Overdue is calculated against ").Append(r.AsOfDate.ToString("yyyy-MM-dd")).Append(" UTC.</p><table><thead><tr><th>Work</th><th>Owner</th><th>Due</th><th>Priority</th><th>Status</th></tr></thead><tbody>");
            foreach (var a in r.Actions) s.Append("<tr><td>").Append(E(a.Description)).Append("</td><td>").Append(E(a.Owner)).Append("</td><td>")
                .Append(E(a.DueDate?.ToString("yyyy-MM-dd"))).Append("</td><td>").Append(E(a.Priority)).Append("</td><td>").Append(E(a.Status)).Append(a.Overdue ? " (Overdue)" : "").Append("</td></tr>");
            s.Append("</tbody></table>");
            if (r.Actions.Count == 0) s.Append("<p>No action items recorded.</p>");
        }
        return s.Append("</body></html>").ToString();
    }
}
public sealed record MeetingReport(long MeetingOccurrenceId, string MeetingCode, string MeetingTitle, string StatusName, DateTime AsOf,
    DateTime ScheduledStart, DateTime ScheduledEnd, string? Location, string Scope, string MinutesMessage,
    ReportMinutes? Minutes, List<ReportTopic> Agenda, DateOnly AsOfDate, List<ReportAction> Actions){ public long? FacilityId {get;init;} public string? FacilityPath {get;init;} }
public sealed record ReportMinutes(int? Revision, bool Final, string? Summary, string? Discussion, string? Decision, string? Conclusion,
    string? PreparedBy, DateTime? PreparedOn, string? ApprovedBy, DateTime? ApprovedOn);
public sealed record ReportTopic(int Sequence, string Title, string Status);
public sealed record ReportAction(long Id, string Description, string? Owner, DateOnly? DueDate, string Priority, string Status, bool Overdue,
    string? Agenda, string? ClosedBy, DateTime? ClosedOn);
public sealed record MeetingReportFile(byte[] Bytes, string ContentType, string Filename);
