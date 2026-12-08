using System.Security.Claims;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
namespace CorporateSafetyMeeting.API.SignalR;
[Authorize(Policy = "Room")]
public sealed class CallHub(MeetingRoomService rooms) : Hub
{
    private Guid Session => Guid.TryParse(Context.User?.FindFirstValue("session"), out var session) ? session : throw new HubException("Sign in again to join a room.");
    public Task<RoomState> JoinMeeting(long meetingOccurrenceId) => Safe(() => rooms.Join(meetingOccurrenceId, Context.ConnectionId, Session));
    public Task<RoomState> Heartbeat() => Safe(() => rooms.Heartbeat(Context.ConnectionId, Session));
    public Task LeaveMeeting() => rooms.Leave(Context.ConnectionId);
    public Task<MediaWelcome> JoinMedia(bool microphoneOn, bool cameraOn) => Safe(() => rooms.JoinMedia(Context.ConnectionId, Session, microphoneOn, cameraOn));
    public Task<bool> LeaveMedia() => Safe(() => rooms.LeaveMedia(Context.ConnectionId));
    public Task<bool> SetMediaState(bool microphoneOn, bool cameraOn) => Safe(() => rooms.SetMediaState(Context.ConnectionId, Session, microphoneOn, cameraOn));
    public Task<bool> SetPresentationState(bool microphoneOn, bool screenOn) => Safe(() => rooms.SetMediaState(Context.ConnectionId, Session, microphoneOn, false, screenOn));
    public Task<RoomChatMessage> SendChat(string text) => Safe(() => rooms.SendChat(Context.ConnectionId, Session, text));
    public Task<List<RoomChatMessage>> ChatHistory() => Safe(() => rooms.ChatHistory(Context.ConnectionId, Session));
    public Task<bool> SendMediaSignal(string targetPeerId, MediaSignal signal) => Safe(() => rooms.RelayMedia(Context.ConnectionId, Session, targetPeerId, signal));
    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await rooms.Leave(Context.ConnectionId, "Disconnected"); await base.OnDisconnectedAsync(exception);
    }
    private static async Task<T> Safe<T>(Func<Task<T>> action)
    {
        try { return await action(); }
        catch (Exception error) when (error is MeetingAccessException or RequestConflictException or RequestValidationException)
        { throw new HubException(error.Message); }
    }
}
