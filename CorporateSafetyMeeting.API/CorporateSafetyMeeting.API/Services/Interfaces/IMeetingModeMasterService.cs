public interface IMeetingModeMasterService
{
    Task<List<MeetingModeMaster>> GetAllAsync();

    Task<MeetingModeMaster?> GetByIdAsync(int id);
}