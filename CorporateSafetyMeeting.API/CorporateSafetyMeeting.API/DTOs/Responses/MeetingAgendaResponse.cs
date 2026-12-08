namespace CorporateSafetyMeeting.API.DTOs.Responses
{
    public class MeetingAgendaResponse
    {
        public long MeetingAgendaId { get; set; }

        public long MeetingOccurrenceId { get; set; }

        public int SequenceNo { get; set; }

        public string AgendaTitle { get; set; } = string.Empty;

        public string? AgendaDescription { get; set; }

        public int? PresenterEmployeeId { get; set; }

        public int? EstimatedMinutes { get; set; }

        public string? Remarks { get; set; }

        public char IsDeleted { get; set; }

        public int? DeletedBy { get; set; }

        public DateTime? DeletedOn { get; set; }

        public string? DeleteReason { get; set; }

        public int CreatedBy { get; set; }

        public DateTime? CreatedOn { get; set; }

        public int? ModifiedBy { get; set; }

        public DateTime? ModifiedOn { get; set; }

        public int AgendaStatusId { get; set; }
        public string StatusName { get; set; } = "";
        public bool StatusActive { get; set; }
        public string? PresenterName { get; set; }
        public string? PresenterCode { get; set; }
        public bool PresenterActive { get; set; }
        public string Version { get; set; } = "";
    }

    public sealed record MeetingAgendaPage(long MeetingOccurrenceId, string MeetingCode, string MeetingTitle,
        string StatusName, bool CanEdit, bool CanViewRemoved, string? ReadOnlyReason, double ScheduledMinutes,
        List<MeetingAgendaResponse> Items, List<AgendaPresenter> Presenters,
        bool CanProgress, string ProgressMessage, Dictionary<long, List<string>> ProgressActions);
    public sealed record AgendaPresenter(int EmployeeId, string EmployeeName, string EmployeeCode);
    public sealed record AgendaProgressHistoryPage(List<AgendaProgressHistoryEntry> Items, long? NextBeforeId);
    public sealed class AgendaProgressHistoryEntry
    {
        public long AuditId { get; set; }
        public string ActionType { get; set; } = "";
        public string ChangedByName { get; set; } = "";
        public DateTime? ChangedOn { get; set; }
        public string? FromStatus { get; set; }
        public string? ToStatus { get; set; }
        public string? Note { get; set; }
    }
}
