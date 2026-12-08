using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed record MediaPeer(string PeerId, int EmployeeId, string EmployeeName, bool MicrophoneOn, bool CameraOn, bool ScreenOn = false, long? GuestId = null);
public sealed record MediaWelcome(string PeerId, List<MediaPeer> Peers, MediaIceConfiguration Configuration);
public sealed record MediaDescription(string Type, string Sdp);
public sealed record MediaCandidate(string Candidate, string? SdpMid, int? SdpMLineIndex, string? UsernameFragment);
public sealed record MediaSignal(MediaDescription? Description, MediaCandidate? Candidate);
internal sealed class MediaEndpoint(long occurrence, MediaPeer peer)
{
    public long Occurrence { get; } = occurrence;
    public MediaPeer Peer { get; set; } = peer;
    public Queue<DateTime> Signals { get; } = new();
}

public sealed partial class MeetingRoomService
{
    private async Task<bool> MediaAllowed(long occurrence)
    {
        var series = await (from meeting in db.MeetingOccurrences.AsNoTracking()
                            join plan in db.MeetingSeries.AsNoTracking() on meeting.MeetingSeriesId equals plan.MeetingSeriesId
                            join mode in db.MeetingModesMasters.AsNoTracking() on plan.MeetingModeId equals mode.MeetingModeId
                            where meeting.MeetingOccurrenceId == occurrence && mode.IsDeleted == 'N'
                            select new { plan.MeetingSeriesId, mode.MeetingModeName }).SingleOrDefaultAsync();
        if (series is null || series.MeetingModeName.Trim().ToLowerInvariant() is not ("online" or "hybrid")) return false;
        // Occurrence has no source-schedule FK in the existing schema. Never guess which disabled
        // schedule it came from: any disabled schedule in the series conservatively disables media.
        // Directly created occurrences without schedules use their explicit Online/Hybrid series mode.
        return !await db.MeetingSchedules.AsNoTracking().AnyAsync(x => x.MeetingSeriesId == series.MeetingSeriesId && x.OnlineMeetingEnabled != 'Y');
    }
    // All access is serialized by RoomRuntime.Gate. The occurrence lock also serializes with host end.
    private async Task<MeetingRoomPresence> RequireMediaPresence(string connection, Guid session)
    {
        var presence = await Presence(connection, session);
        if (presence is null || presence.InstanceId != runtime.InstanceId || presence.LastSeenOn < MeetingLifecycle.UtcNow().AddSeconds(-LeaseSeconds))
            throw new RequestConflictException("Join the room again before connecting audio or video.");
        var meeting = await MeetingLifecycle.LockAsync(db, presence.MeetingOccurrenceId) ?? throw new MeetingAccessException(404);
        await RequireIdentity(session); await access.RequireOccurrence(presence.MeetingOccurrenceId); MeetingLifecycle.RequireActive(meeting);
        if (!await MediaAllowed(presence.MeetingOccurrenceId)) throw new RequestConflictException("Audio/video is disabled for this meeting's mode or schedule. Attendance is still available.");
        return presence;
    }

    public async Task<MediaWelcome> JoinMedia(string connection, Guid session, bool microphone, bool camera)
    {
        await runtime.Gate.WaitAsync();
        try
        {
            MediaEndpoint endpoint; MediaIceConfiguration configuration; long occurrence;
            await using (var transaction = await db.Database.BeginTransactionAsync())
            {
                var presence = await RequireMediaPresence(connection, session); occurrence = presence.MeetingOccurrenceId;
                configuration = mediaConfiguration.Create(presence.EmployeeId);
                if (!runtime.Media.TryGetValue(connection, out endpoint!))
                {
                    var others = runtime.Media.Values.Where(x => x.Occurrence == occurrence).ToList();
                    if (others.Any(x => x.Peer.EmployeeId == presence.EmployeeId && x.Peer.GuestId == presence.GuestId))
                        throw new RequestConflictException("Audio/video is already connected in another tab. Disconnect it there first.");
                    if (others.Count >= mediaConfiguration.Capacity)
                        throw new RequestConflictException($"All {mediaConfiguration.Capacity} audio/video places are occupied. You can remain in the room.");
                    var name = await PresenceName(presence);
                    endpoint = new(occurrence, new(Guid.NewGuid().ToString("N"), presence.EmployeeId, name, microphone, camera, false, presence.GuestId));
                }
                await transaction.CommitAsync();
                runtime.Media[connection] = endpoint;
            }
            await Publish(occurrence);
            return new(endpoint.Peer.PeerId, runtime.Media.Values.Where(x => x.Occurrence == occurrence).Select(x => x.Peer).ToList(), configuration);
        }
        finally { runtime.Gate.Release(); }
    }

    public async Task<bool> LeaveMedia(string connection)
    {
        await runtime.Gate.WaitAsync();
        try
        {
            if (runtime.Media.Remove(connection, out var endpoint)) await Publish(endpoint.Occurrence);
            return true;
        }
        finally { runtime.Gate.Release(); }
    }

    public async Task<bool> SetMediaState(string connection, Guid session, bool microphone, bool camera, bool screen = false)
    {
        await runtime.Gate.WaitAsync();
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            await RequireMediaPresence(connection, session);
            if (!runtime.Media.TryGetValue(connection, out var endpoint)) throw new RequestConflictException("Connect audio/video first.");
            endpoint.Peer = endpoint.Peer with { MicrophoneOn = microphone, CameraOn = camera && !screen, ScreenOn = screen };
            await transaction.CommitAsync(); await Publish(endpoint.Occurrence); return true;
        }
        finally { runtime.Gate.Release(); }
    }

    public async Task<bool> RelayMedia(string connection, Guid session, string targetPeerId, MediaSignal signal)
    {
        ValidateSignal(targetPeerId, signal);
        await runtime.Gate.WaitAsync();
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            var source = await RequireMediaPresence(connection, session);
            if (!runtime.Media.TryGetValue(connection, out var sender)) throw new RequestConflictException("Connect audio/video first.");
            var recipient = runtime.Media.SingleOrDefault(x => x.Value.Peer.PeerId == targetPeerId && x.Value.Occurrence == source.MeetingOccurrenceId && x.Key != connection);
            if (recipient.Value is null) throw new RequestConflictException("This media participant is no longer available.");
            var target = await Presence(recipient.Key);
            if (target is null || target.InstanceId != runtime.InstanceId || target.LastSeenOn < MeetingLifecycle.UtcNow().AddSeconds(-LeaseSeconds) ||
                !await CanRead(target.SessionId, source.MeetingOccurrenceId)) throw new RequestConflictException("This media participant is no longer available.");
            var now = DateTime.UtcNow;
            while (sender.Signals.TryPeek(out var sent) && sent < now.AddSeconds(-10)) sender.Signals.Dequeue();
            if (sender.Signals.Count >= 160) throw new RequestConflictException("Too many media connection requests. Wait a moment and retry audio/video.");
            sender.Signals.Enqueue(now);
            // Never accept a caller-supplied sender identity; never broadcast SDP/ICE or store it in the DB/logs.
            await hub.Clients.Client(recipient.Key).SendAsync("MediaSignal", sender.Peer.PeerId, signal);
            await transaction.CommitAsync(); return true;
        }
        finally { runtime.Gate.Release(); }
    }

    private static void ValidateSignal(string peerId, MediaSignal? signal)
    {
        var valid = Guid.TryParseExact(peerId, "N", out _) && signal is not null && ((signal.Description is null) != (signal.Candidate is null));
        if (signal?.Description is { } d) valid &= d.Type is "offer" or "answer" && !string.IsNullOrWhiteSpace(d.Sdp) && d.Sdp.Length <= 65536;
        if (signal?.Candidate is { } c) valid &= c.Candidate is not null && c.Candidate.Length <= 4096 &&
            (c.SdpMid is null || c.SdpMid.Length <= 32) && (c.SdpMLineIndex is null || c.SdpMLineIndex is >= 0 and <= 16) &&
            (c.SdpMid is not null || c.SdpMLineIndex is not null) && (c.UsernameFragment is null || c.UsernameFragment.Length <= 256);
        if (!valid) throw new RequestValidationException("Invalid media signal.");
    }
}
