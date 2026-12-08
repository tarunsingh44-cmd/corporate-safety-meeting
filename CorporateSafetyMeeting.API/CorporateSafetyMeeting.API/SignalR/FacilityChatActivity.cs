using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.SignalR;

namespace CorporateSafetyMeeting.API.SignalR;

// Activity is a short lease in this API process, never a message or attendance record.
public sealed record ChatViewing(long ChannelId, DateTime ExpiresAt, DateTime TypingUntil);
public sealed class ChatConnection(Guid session, int employee, Action abort)
{
    public Guid Session { get; } = session;
    public int Employee { get; } = employee;
    public Action Abort { get; } = abort;
    public string Fingerprint { get; set; } = "";
    public string ActivityFingerprint { get; set; } = "";
    public long? LastActivityChannel { get; set; }
    public DateTime LastActivitySent { get; set; }
    private readonly object gate = new();
    private ChatViewing? viewing;
    private DateTime windowStart;
    private int commands;

    public void LimitActivity()
    {
        lock (gate)
        {
            var now = DateTime.UtcNow;
            if (windowStart < now.AddSeconds(-10)) { windowStart = now; commands = 0; }
            if (++commands > 40) throw new HubException("Chat activity updates are too frequent. Please wait a moment.");
        }
    }
    public ChatViewing? Current()
    {
        lock (gate)
        {
            if (viewing?.ExpiresAt <= DateTime.UtcNow) viewing = null;
            return viewing;
        }
    }
    public void View(long channel)
    {
        lock (gate) viewing = new(channel, DateTime.UtcNow.AddSeconds(35),
            viewing?.ChannelId == channel && viewing.ExpiresAt > DateTime.UtcNow ? viewing.TypingUntil : DateTime.MinValue);
    }
    public void Clear() { lock (gate) viewing = null; }
    public bool Type(long channel, bool active)
    {
        lock (gate)
        {
            if (viewing is null || viewing.ChannelId != channel || viewing.ExpiresAt <= DateTime.UtcNow) return false;
            viewing = viewing with { TypingUntil = active ? DateTime.UtcNow.AddSeconds(6) : DateTime.MinValue };
            return true;
        }
    }
}
public sealed record ChatActivityPerson(int EmployeeId, string EmployeeName, int TypingForMilliseconds);
public sealed record ChatActivitySnapshot(long ChannelId, bool Available, int ViewerCount, List<ChatActivityPerson> People);

public static class FacilityChatActivity
{
    public static bool CanType(ChatRights rights, FacilityChatChannel channel) =>
        rights.Can("editOwn") || rights.Can("reply") || (channel.Kind == "Announcements" ? rights.Can("publish") : rights.Can("send"));

    // The caller supplies only connections whose sessions were revalidated in this cycle.
    public static async Task Publish(
        List<KeyValuePair<string, ChatConnection>> valid,
        ChatAccessSnapshot policy, IHubContext<FacilityChatHub> hub, CancellationToken token)
    {
        var watching = new List<(string Id, ChatConnection Connection, ChatViewing View)>();
        foreach (var pair in valid)
        {
            var view = pair.Value.Current();
            if (view is not null)
            {
                var channel = policy.Channels.FirstOrDefault(c => c.Id == view.ChannelId);
                var rights = channel is null ? null : policy.Rights(pair.Value.Employee, channel);
                if (rights is null || !rights.Can("read")) { pair.Value.Clear(); view = null; }
                else if (!CanType(rights, channel!))
                {
                    pair.Value.Type(view.ChannelId, false);
                    view = pair.Value.Current();
                }
            }
            if (view is not null) watching.Add((pair.Key, pair.Value, view));
            else if (pair.Value.LastActivityChannel is long previous)
            {
                await hub.Clients.Client(pair.Key).SendAsync("ActivityChanged",
                    new ChatActivitySnapshot(previous, false, 0, []), token);
                pair.Value.LastActivityChannel = null;
                pair.Value.ActivityFingerprint = "";
            }
        }
        var now = DateTime.UtcNow;
        foreach (var channel in watching.GroupBy(c => c.View.ChannelId))
        {
            var people = channel.GroupBy(c => c.Connection.Employee).OrderBy(g => g.Key)
                .Select(g => new { Id = g.Key, TypingUntil = g.Max(c => c.View.TypingUntil) }).ToList();
            var fingerprint = channel.Key + ":" + string.Join(";", people.Select(p =>
                p.Id + ":" + policy.Name(p.Id) + ":" + (p.TypingUntil > now ? p.TypingUntil.Ticks : 0)));
            var frame = new ChatActivitySnapshot(channel.Key, true, people.Count, people.Take(50).Select(p =>
                new ChatActivityPerson(p.Id, policy.Name(p.Id), Math.Clamp((int)(p.TypingUntil > now ? (p.TypingUntil - now).TotalMilliseconds : 0), 0, 6000))).ToList());
            foreach (var recipient in channel)
            {
                var connection = recipient.Connection;
                if (connection.ActivityFingerprint == fingerprint && connection.LastActivitySent > now.AddSeconds(-10)) continue;
                await hub.Clients.Client(recipient.Id).SendAsync("ActivityChanged", frame, token);
                connection.ActivityFingerprint = fingerprint;
                connection.LastActivityChannel = channel.Key;
                connection.LastActivitySent = now;
            }
        }
    }
}
