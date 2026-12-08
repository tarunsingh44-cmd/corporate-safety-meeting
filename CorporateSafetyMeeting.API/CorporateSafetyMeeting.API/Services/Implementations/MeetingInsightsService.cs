using System.Data;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class MeetingInsightsService(ApplicationDbContext db, MeetingAccess access)
{
    public async Task<object> GetAsync(DateOnly? from, DateOnly? to, string? department, int? meetingTypeId, long? facilityId=null, bool includeDescendants=true, bool unassigned=false)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var start = from ?? today.AddDays(-90); var end = to ?? today.AddDays(30);
        if (end < start || end.DayNumber - start.DayNumber > 366) throw new RequestValidationException("Choose an ordered date range of at most 367 calendar days.");
        if (department?.Length > 100 || meetingTypeId is <= 0) throw new RequestValidationException("Choose a valid department and meeting type.");
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
        if(facilityId is <=0 || facilityId.HasValue && unassigned)throw new RequestValidationException("Choose one facility or meetings without a facility.");
        var choices=await FacilityIntegrationService.Options(db);
        if(facilityId.HasValue&&!choices.Facilities.Any(f=>f.Id==facilityId))throw new RequestValidationException("Choose an existing facility.");
        var managed = access.ManagedOccurrences();
        var recordedBranches=await db.MeetingOccurrences.AsNoTracking().Where(m=>managed.Contains(m.MeetingOccurrenceId)).Select(m=>m.FacilityAncestorIds).ToListAsync();
        var recordedIds=recordedBranches.SelectMany(ids=>ids).ToHashSet();
        var facilities=choices.Facilities.Where(f=>recordedIds.Contains(f.Id)).ToList();
        var series = db.MeetingSeries.AsNoTracking().Where(s => access.ManagedSeries().Contains(s.MeetingSeriesId));
        var departments = await series.Where(s => s.Department != null && s.Department != "").Select(s => s.Department!).Distinct().OrderBy(x => x).ToListAsync();
        var types = await db.MeetingTypes.AsNoTracking().Where(t => series.Select(s => s.MeetingTypeId).Contains(t.MeetingTypeId))
            .OrderBy(t => t.MeetingTypeName).Select(t => new { Id = t.MeetingTypeId, Name = t.MeetingTypeName }).ToListAsync();
        var query = db.MeetingOccurrences.AsNoTracking().Where(m => managed.Contains(m.MeetingOccurrenceId) && m.OccurrenceDate >= start && m.OccurrenceDate <= end);
        if (!string.IsNullOrEmpty(department)) query = query.Where(m => m.MeetingSeries!.Department == department);
        if (meetingTypeId.HasValue) query = query.Where(m => m.MeetingSeries!.MeetingTypeId == meetingTypeId.Value);
        if(unassigned)query=query.Where(m=>m.FacilityId==null);
        if(facilityId.HasValue)query=query.Where(m=>m.FacilityId==facilityId || includeDescendants && m.FacilityAncestorIds.Contains(facilityId.Value));
        var meetings = await query.Select(m => new { Id = m.MeetingOccurrenceId, m.MeetingCode, Title = m.MeetingSeries!.Title,
            Date = m.OccurrenceDate, Status = m.MeetingStatus!.StatusName }).ToListAsync();
        var ids = query.Select(m => m.MeetingOccurrenceId);
        var completedIds = query.Where(m => m.MeetingStatus!.StatusName == "Completed" || m.MeetingStatus.StatusName == "Closed").Select(m => m.MeetingOccurrenceId);
        // Coverage counts distinct currently assigned people with ANY original record. It does not infer absence
        // or mix reviewed corrections into original evidence. Raw statuses may be corrected in the meeting report.
        var assigned = await db.MeetingParticipants.AsNoTracking().Where(p => completedIds.Contains(p.MeetingOccurrenceId) && p.IsDeleted == 'N')
            .Select(p => new { p.MeetingOccurrenceId, p.EmployeeId }).Distinct().ToListAsync();
        var records = await db.MeetingAttendances.AsNoTracking().Where(a => completedIds.Contains(a.MeetingOccurrenceId))
            .Select(a => new { a.MeetingOccurrenceId, a.EmployeeId }).Distinct().ToListAsync();
        var recorded = records.Select(a => (a.MeetingOccurrenceId, a.EmployeeId)).ToHashSet();
        var dates = meetings.ToDictionary(m => m.Id, m => m.Date.ToString("yyyy-MM"));
        var trends = new List<object>();
        for (var month = new DateOnly(start.Year, start.Month, 1); month <= end; month = month.AddMonths(1))
        {
            var key = month.ToString("yyyy-MM"); var people = assigned.Where(a => dates[a.MeetingOccurrenceId] == key).ToList();
            var covered = people.Count(a => recorded.Contains((a.MeetingOccurrenceId, a.EmployeeId)));
            trends.Add(new { Month = key, CompletedMeetings = meetings.Count(m => dates[m.Id] == key && (m.Status == "Completed" || m.Status == "Closed")),
                Assigned = people.Count, Recorded = covered, NotRecorded = people.Count - covered,
                CoveragePercent = people.Count == 0 ? (decimal?)null : Math.Round(100m * covered / people.Count, 1) });
            if (month.Year == end.Year && month.Month == end.Month) break;
        }
        var employees = db.Database.SqlQuery<InsightEmployee>($"""SELECT "EmployeeId", "EmployeeName" FROM "Employees" """);
        var overdueQuery = db.MeetingActionItems.AsNoTracking().Where(a => ids.Contains(a.MeetingOccurrenceId) && a.IsDeleted == 'N' &&
            a.TargetDate < today && !a.ClosedBy.HasValue && !a.ClosedOn.HasValue && a.ActionItemStatus!.IsDeleted == 'N' &&
            (a.ActionItemStatus.StatusName == "Open" || a.ActionItemStatus.StatusName == "In Progress"));
        var overdueCount = await overdueQuery.CountAsync();
        var overdue = await (from a in overdueQuery join e in employees on a.AssignedToEmployeeId equals e.EmployeeId into owners from e in owners.DefaultIfEmpty()
            orderby a.TargetDate, a.MeetingActionItemId
            select new { Id = a.MeetingActionItemId, MeetingId = a.MeetingOccurrenceId, MeetingCode = a.MeetingOccurrence!.MeetingCode,
                Title = a.MeetingOccurrence.MeetingSeries!.Title, Description = a.ActionDescription, Owner = e == null ? null : e.EmployeeName,
                DueDate = a.TargetDate, Priority = a.Priority!.PriorityName, Status = a.ActionItemStatus!.StatusName }).Take(200).ToListAsync();
        var pendingQuery = from m in query
            join n in db.MeetingMinutes.AsNoTracking() on m.MeetingOccurrenceId equals n.MeetingOccurrenceId into notes
            from n in notes.DefaultIfEmpty()
            where m.MeetingStatus!.IsDeleted == 'N' && m.MeetingStatus.StatusName == "Completed" && m.ActualStartDateTime.HasValue &&
                m.ActualEndDateTime >= m.ActualStartDateTime && m.ActualEndDateTime <= MeetingLifecycle.UtcNow() &&
                m.CancelledOn == null && m.CancelledBy == null && (m.CancellationReason == null || m.CancellationReason == "") &&
                (n == null || n.IsFinal != 'Y' && n.ApprovedBy == null && n.ApprovedOn == null)
            select new { MeetingId = m.MeetingOccurrenceId, m.MeetingCode, Title = m.MeetingSeries!.Title, Date = m.OccurrenceDate,
                Ready = n != null && n.Summary != null && n.Summary.Trim() != "" && n.Decision != null && n.Decision.Trim() != "" };
        var pendingCount = await pendingQuery.CountAsync();
        var pending = await pendingQuery.OrderBy(p => p.Date).ThenBy(p => p.MeetingId).Take(200).ToListAsync();
        var result = new { From = start, To = end, AsOf = DateTime.UtcNow, AsOfDate = today, Department = department, MeetingTypeId = meetingTypeId,
            FacilityId=facilityId,IncludeDescendants=includeDescendants,Unassigned=unassigned,Facilities=facilities,
            Scope = access.IsAdministrator ? "All meetings" : "Meetings you organize", Departments = departments, MeetingTypes = types,
            TotalMeetings = meetings.Count, Statuses = meetings.GroupBy(m => m.Status).OrderBy(g => g.Key).Select(g => new { Status = g.Key, Count = g.Count() }).ToList(),
            Attendance = trends, OverdueCount = overdueCount, Overdue = overdue, PendingCount = pendingCount, Pending = pending, QueueLimit = 200 };
        await transaction.CommitAsync(); return result;
    }
}
public sealed class InsightEmployee
{
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = "";
}
