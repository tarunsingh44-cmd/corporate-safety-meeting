public class MeetingType
{
    public int MeetingTypeId { get; set; }

    public string MeetingTypeName { get; set; } = string.Empty;

    public string? Description { get; set; }

    public char IsRecurringAllowed { get; set; }

    public char IsDeleted { get; set; }

    public DateTime CreatedOn { get; set; }

    public DateTime? ModifiedOn { get; set; }
}