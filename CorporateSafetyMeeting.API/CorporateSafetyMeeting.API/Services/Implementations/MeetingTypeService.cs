using CorporateSafetyMeeting.API.Data;
using Microsoft.EntityFrameworkCore;

public class MeetingTypeService : IMeetingTypeService
{
    private readonly ApplicationDbContext _context;

    public MeetingTypeService(ApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<List<MeetingType>> GetAllAsync()
    {
        return await _context.MeetingTypes
            .Where(x => x.IsDeleted == 'N')
            .OrderBy(x => x.MeetingTypeName)
            .ToListAsync();
    }

    public async Task<MeetingType?> GetByIdAsync(int id)
    {
        return await _context.MeetingTypes
            .FirstOrDefaultAsync(x =>
                x.MeetingTypeId == id &&
                x.IsDeleted == 'N');
    }
}