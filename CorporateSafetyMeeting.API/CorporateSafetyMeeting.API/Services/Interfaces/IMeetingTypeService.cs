public interface IMeetingTypeService
{
    Task<List<MeetingType>> GetAllAsync();

    Task<MeetingType?> GetByIdAsync(int id);
}