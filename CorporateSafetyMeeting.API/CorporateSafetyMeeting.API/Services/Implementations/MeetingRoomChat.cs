using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed record RoomChatMessage(string Id, int EmployeeId, string Name, string Text, DateTime SentOn, long? GuestId = null);
internal sealed class RoomChatBuffer
{
    public List<RoomChatMessage> Messages { get; } = [];
    public Dictionary<string, Queue<DateTime>> Rates { get; } = [];
}
public sealed partial class MeetingRoomService
{
    private async Task<MeetingRoomPresence> RequireChatPresence(string connection, Guid session)
    {
        var presence = await Presence(connection, session);
        if (presence is null || presence.InstanceId != runtime.InstanceId || presence.LastSeenOn < MeetingLifecycle.UtcNow().AddSeconds(-LeaseSeconds))
            throw new RequestConflictException("Join the room again before using chat.");
        var meeting = await MeetingLifecycle.LockAsync(db, presence.MeetingOccurrenceId) ?? throw new MeetingAccessException(404);
        await RequireIdentity(session); await access.RequireOccurrence(presence.MeetingOccurrenceId); MeetingLifecycle.RequireActive(meeting);
        return presence;
    }
    public async Task<List<RoomChatMessage>> ChatHistory(string connection, Guid session)
    {
        await runtime.Gate.WaitAsync();
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            var presence = await RequireChatPresence(connection, session);
            var history = runtime.Chats.TryGetValue(presence.MeetingOccurrenceId, out var chat) ? chat.Messages.ToList() : [];
            await transaction.CommitAsync(); return history;
        }
        finally { runtime.Gate.Release(); }
    }
    public async Task<RoomChatMessage> SendChat(string connection, Guid session, string text)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length > 2000) throw new RequestValidationException("Enter a message of 1 to 2,000 characters.");
        await runtime.Gate.WaitAsync();
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            var presence = await RequireChatPresence(connection, session);
            var name = await PresenceName(presence);
            if (!runtime.Chats.TryGetValue(presence.MeetingOccurrenceId, out var chat)) runtime.Chats[presence.MeetingOccurrenceId] = chat = new();
            var identity = presence.GuestId.HasValue ? "g:" + presence.GuestId : "e:" + presence.EmployeeId;
            if (!chat.Rates.TryGetValue(identity, out var rate)) chat.Rates[identity] = rate = new();
            var now = DateTime.UtcNow;
            while (rate.TryPeek(out var sent) && sent <= now.AddMinutes(-1)) rate.Dequeue();
            if (rate.Count >= 20) throw new RequestConflictException("Too many chat messages. Wait a minute before sending more.");
            var message = new RoomChatMessage(Guid.NewGuid().ToString("N"), presence.EmployeeId, name, text.Trim(), now, presence.GuestId);
            var recipients = await db.RoomPresences.AsNoTracking().Where(x => x.MeetingOccurrenceId == presence.MeetingOccurrenceId &&
                x.InstanceId == runtime.InstanceId && x.LastSeenOn >= MeetingLifecycle.UtcNow().AddSeconds(-LeaseSeconds)).ToListAsync();
            recipients.AddRange((await db.GuestRoomPresences.AsNoTracking().Where(x=>x.MeetingOccurrenceId==presence.MeetingOccurrenceId &&
                x.InstanceId==runtime.InstanceId && x.LastSeenOn>=MeetingLifecycle.UtcNow().AddSeconds(-LeaseSeconds)).ToListAsync()).Select(GuestPresence));
            // Revalidate every recipient; the identity cached by SignalR is not sufficient after account/participant changes.
            var targets = new List<string>();
            foreach (var recipient in recipients)
                if (await CanRead(recipient.SessionId, presence.MeetingOccurrenceId)) targets.Add(recipient.ConnectionId);
            await transaction.CommitAsync();
            rate.Enqueue(now); chat.Messages.Add(message);
            if (chat.Messages.Count > 100) chat.Messages.RemoveAt(0);
            await hub.Clients.Clients(targets).SendAsync("ChatMessage", message);
            return message;
        }
        finally { runtime.Gate.Release(); }
    }
}
