using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
namespace CorporateSafetyMeeting.API.Services.Interfaces;

public interface IMeetingActionItemService
{
    Task<ActionItemsPage> GetOccurrenceAsync(long id);
    Task<ActionItemView?> GetByIdAsync(long id);
    Task<ActionItemView> CreateAsync(CreateMeetingActionItemRequest request);
    Task<ActionItemView?> UpdateAsync(long id, UpdateMeetingActionItemRequest request);
    Task<ActionItemView?> TransitionAsync(long id, TransitionActionItemRequest request);
    Task<ActionHistoryPage> HistoryAsync(long id, long? beforeId);
    Task<List<MyActionItem>> MineAsync();
}
