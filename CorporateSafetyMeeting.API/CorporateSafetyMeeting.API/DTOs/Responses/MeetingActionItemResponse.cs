namespace CorporateSafetyMeeting.API.DTOs.Responses;

public class MeetingActionItemResponse
{
    public long MeetingActionItemId { get; set; }
    public long MeetingOccurrenceId { get; set; }
    public long? MeetingAgendaId { get; set; }
    public string ActionDescription { get; set; } = "";
    public int? AssignedToEmployeeId { get; set; }
    public DateOnly? TargetDate { get; set; }
    public int? ClosedBy { get; set; }
    public DateTime? ClosedOn { get; set; }
    public char? IsDeleted { get; set; }
    public int CreatedBy { get; set; }
    public DateTime? CreatedOn { get; set; }
    public int? ModifiedBy { get; set; }
    public DateTime? ModifiedOn { get; set; }
    public int PriorityId { get; set; }
    public int ActionItemStatusId { get; set; }
    public string PriorityName { get; set; } = "";
    public string StatusName { get; set; } = "";
    public bool StatusActive { get; set; }
    public string? AssignedToName { get; set; }
    public string? AssignedToCode { get; set; }
    public string? AgendaTitle { get; set; }
    public string? ClosedByName { get; set; }
    public string Version { get; set; } = "";
}
public sealed record ActionItemView(MeetingActionItemResponse Item, bool CanEdit, bool OwnerEligible, bool IsOverdue, List<string> AllowedActions);
public sealed record MyActionItem(ActionItemView View, string MeetingCode, string MeetingTitle, DateTime MeetingStart, string TimeZone);
public sealed record ActionOwner(int EmployeeId, string EmployeeName, string EmployeeCode);
public sealed record ActionPriority(int PriorityId, string PriorityName);
public sealed record ActionAgenda(long MeetingAgendaId, string AgendaTitle);
public sealed record ActionItemsPage(long MeetingOccurrenceId, string MeetingCode, string MeetingTitle, string StatusName,
    bool CanManage, bool CanCreate, string Message, DateOnly AsOfDate, List<ActionItemView> Items,
    List<ActionOwner> Owners, List<ActionPriority> Priorities, List<ActionAgenda> Agenda);
public sealed record ActionHistoryPage(List<ActionHistoryEntry> Items, long? NextBeforeId);
public sealed record ActionHistoryEntry(long AuditId, string ActionType, string ChangedByName, DateTime? ChangedOn,
    string? Note, MeetingActionItemResponse? Before, MeetingActionItemResponse? After);
