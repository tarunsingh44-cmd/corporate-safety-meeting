public class MeetingModeMaster
{
    public int MeetingModeId { get; set; }

    public string MeetingModeName { get; set; } = string.Empty;

    public string? Description { get; set; }

    public char IsDeleted { get; set; }

    public DateTime CreatedOn { get; set; }

    public DateTime? ModifiedOn { get; set; }
}