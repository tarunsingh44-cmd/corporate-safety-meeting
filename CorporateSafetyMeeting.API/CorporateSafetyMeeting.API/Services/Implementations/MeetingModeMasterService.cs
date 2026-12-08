using CorporateSafetyMeeting.API.Data;
using Microsoft.EntityFrameworkCore;

public class MeetingModeMasterService : IMeetingModeMasterService
{
    private readonly ApplicationDbContext _context;

    public MeetingModeMasterService(ApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<List<MeetingModeMaster>> GetAllAsync()
    {
        return await _context.MeetingModesMasters
            .Where(x => x.IsDeleted == 'N')
            .OrderBy(x => x.MeetingModeName)
            .ToListAsync();
    }

    public async Task<MeetingModeMaster?> GetByIdAsync(int id)
    {
        return await _context.MeetingModesMasters
            .FirstOrDefaultAsync(x =>
                x.MeetingModeId == id &&
                x.IsDeleted == 'N');
    }
}