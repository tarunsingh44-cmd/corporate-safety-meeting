# How the video meeting works

## A practical guide to your Corporate Safety Meeting project

Prepared 4 November 2026; updated 5 November 2026. Start with sections 1–4; the later sections explain the code and deployment.

## 1. Try a meeting

1. Start the API and Angular app. Open `http://localhost:4200/CorporateSafetyMeeting.Web/`.
2. Sign in as the owner or organizer. Create a meeting and assign participants with employee accounts. The host starts the scheduled meeting.
3. Open **Meeting details → Open meeting room → Join room**. Attendance begins. Your camera and microphone are still off.
4. Choose **Connect camera & mic**, **Audio only**, or **Listen only**. Allow browser permissions when asked. Listen only needs no camera or microphone permission.
5. Another participant signs in using a separate browser profile or device, joins the same meeting and connects audio/video. Their tile appears automatically.
6. Use **Mute microphone** and **Turn camera off** during the call. **Disconnect audio/video** releases devices but keeps you in attendance. **Leave room** ends your current attendance visit and closes media.
7. The host can **End meeting for everyone**. After confirmation, the meeting becomes Completed, attendance closes and connected clients release their devices.

Use two different employee accounts for testing. The app permits one audio/video connection per employee per meeting, so opening another tab with the same account will not create a second caller. Use headphones to avoid microphone feedback when testing nearby devices.

Physical meetings remain attendance-only and show the meeting location. Online and Hybrid modes can offer media when the schedule configuration permits it. A disabled online flag is enforced by the API as well as the UI.

## 2. The basic idea

Think of the API as a receptionist. It checks who you are and whether you belong in the meeting. It introduces your browser to the other callers. The browsers then carry the conversation.

```text
Browser A  <--- connection details via SignalR/API --->  Browser B
    |                                                       |
    +============= live WebRTC audio/video =================+

API  <--- meeting status, access and attendance --->  PostgreSQL

If a direct media connection fails:
Browser A  <--- encrypted media via TURN relay --->  Browser B
```

Two connections have different jobs. **SignalR** carries small control messages: who joined, who left, whether a microphone is muted, and how browsers can connect. **WebRTC** carries the actual microphone sound and camera frames. Being connected to SignalR does not prove that audio/video works.

The app does not record audio/video. PostgreSQL keeps meeting and attendance records, not media recordings or SDP/ICE messages.

## 3. What each part does

| Part | Job in this project |
| --- | --- |
| Angular | Shows the room, requests device permission, runs WebRTC and displays video. |
| ASP.NET API | Checks sign-in, meeting membership and lifecycle rules. |
| SignalR hub | Delivers authorized connection messages and room updates. |
| WebRTC | Negotiates and transports live media between browsers. |
| PostgreSQL | Stores meetings, employee membership and attendance intervals. |
| STUN | Helps a browser discover an address reachable through its router. |
| TURN | Relays media when the callers cannot connect directly. |

ICE compares possible network routes and chooses a working pair. These may be direct routes or relay routes. More background: [MDN: WebRTC connectivity](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Connectivity).

## 4. Follow one call from start to finish

1. **Sign in:** the API issues an HttpOnly session cookie. The server associates that session with an employee.
2. **Join room:** `RoomClient` calls `JoinMeeting(meetingId)`. The server checks that the meeting is Active and that the employee has access. It records presence and opens an attendance interval.
3. **Choose devices:** `MeetingMedia.start()` requests camera/microphone access using `getUserMedia()`. Listen only creates an empty local stream instead.
4. **Join media:** `JoinMedia` checks access again and reserves one of the room's media places. The server returns a random peer ID, the media roster and ICE server configuration.
5. **Create a connection:** Angular creates one `RTCPeerConnection` for each other media participant. Each has audio and video senders, even when a device is currently off.
6. **Exchange an offer and answer:** browsers describe the media formats and connection settings they can use. SignalR forwards these descriptions only to the named participant in the same active room.
7. **Exchange ICE candidates:** each browser sends possible network routes. WebRTC tests them and establishes the media connection.
8. **Play media:** incoming tracks are attached to a `MediaStream`, then to a video element's `srcObject`. Your own preview is muted to prevent self-echo. If autoplay is blocked, the tile shows **Play audio/video**.
9. **Keep room state current:** the client sends a heartbeat every 15 seconds. The server checks membership, session validity and meeting completion approximately every two seconds.
10. **Leave or end:** the browser closes peer connections and stops local tracks. The API closes attendance when the employee's final room connection leaves. Ending the meeting also persists the completion time and closes all open attendance intervals atomically.

Browser permission is required before capturing devices. `getUserMedia()` needs a secure context: HTTPS, or localhost during development. An HTTP LAN IP address is not equivalent to localhost. See [MDN: getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

## 5. The unfamiliar words, in plain language

| Term | Meaning |
| --- | --- |
| Track | One source of sound or video. A microphone produces an audio track. |
| Stream | A container holding tracks. A video element plays a stream. |
| Peer | Another browser participating in media. |
| SDP | A text description of the media and connection settings being negotiated. It is not the video itself. |
| Offer / answer | One browser proposes settings; the other responds with compatible settings. |
| ICE candidate | One possible network route to a browser. |
| Negotiation | Agreeing how the two browsers will exchange media. |
| Mesh | Every caller has a connection to every other caller. |
| ICE restart | Gathering and negotiating new routes after a connection problem. |

Both browsers may send an offer at almost the same moment. The code uses **perfect negotiation**: one peer yields when offers collide, while the other keeps its offer. The random peer IDs determine these roles consistently. This avoids both browsers waiting for the other to respond. See [MDN: perfect negotiation](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation).

## 6. Where to find the code

Paths below are relative to the Web or API project directory.

| File | Read it to understand |
| --- | --- |
| Web: `src/app/features/meetings/meeting-room/meeting-room.ts` | Loading a meeting, joining, leaving and host completion. |
| Web: `meeting-room.html` in the same folder | Video layout, device choices and controls. |
| Web: `room-client.ts` in the same folder | SignalR connection, heartbeat, media methods and reconnect events. |
| Web: `meeting-media.ts` in the same folder | Device capture, peer connections, negotiation, ICE, retries and cleanup. |
| Web: `media-tile.ts` in the same folder | Playing local/remote streams and the autoplay fallback. |
| API: `SignalR/CallHub.cs` | Methods that the browser can call. |
| API: `Services/Implementations/MeetingRoomMedia.cs` | Media membership, message validation and private signaling. |
| API: `Services/Implementations/WebRtcConfiguration.cs` | STUN/TURN configuration and temporary relay credentials. |
| API: `Services/Implementations/MeetingRoomService.cs` | Presence, fresh access checks and room snapshots. |
| API: `Services/Implementations/RoomAttendance.cs` | Attendance intervals and duration calculation. |
| API: `SignalR/RoomMaintenance.cs` | Removing expired, revoked or completed room connections. |

Suggested reading order: `meeting-room.html` → `room-client.ts` → `CallHub.cs` → `MeetingRoomMedia.cs` → `meeting-media.ts` → `media-tile.ts`.

In `meeting-media.ts`, follow `start`, `createLink`, `receive`, `toggle`, then `cleanup`. `enqueue` serializes work per peer. `reconcile` compares the server roster with the browser's peer connections. These are the main pieces of the call.

## 7. Controls and cleanup

| Action | What happens |
| --- | --- |
| Mute microphone | Disables the audio track. The sender sends silence; capture remains available for quick unmute. |
| Turn camera off | Stops and removes the video track, then replaces the sender's track with null. |
| Turn camera on | Requests a new video track and attaches it to the existing senders. |
| Listen only | Receives others' media without requesting local devices. It still uses a media place. |
| Disconnect audio/video | Stops tracks, closes peer connections and releases the media place. Attendance continues. |
| Leave room / navigate away | Releases devices and room connection. Attendance closes when the final tab leaves. |
| Signaling reconnect | Stops media immediately. After the room reconnects, you explicitly connect audio/video again. |
| Access removed / meeting ended | The server sends a room closure; the browser tears down media. Periodic checks normally detect this within about two seconds. |

Device permission can resolve after a user has already pressed Cancel or left the page. A generation counter ensures that late-arriving tracks are stopped instead of silently joining the call.

A heartbeat may reach the API just after the host ends a meeting, before the normal room-close notification arrives. The API recognizes the completed meeting, closes its remaining room presence and sends the completion state. The browser then shows the meeting-ended message and releases devices instead of showing an unrelated action error.

The browser attempts two automatic ICE restarts, at 12-second intervals, for an unconnected peer. The retry button can request another attempt. Reconnecting cannot fix missing relay infrastructure on a restrictive network.

## 8. What keeps signaling private

The server derives the sender from its authenticated SignalR connection. A browser cannot choose another employee's identity. Each forwarded message requires current presence, an active meeting, and current access for both sender and recipient. Messages cannot cross meeting boundaries.

Only one SDP description or one ICE candidate is accepted in each message. Payload lengths and signaling rate are bounded. Media peer IDs are random; session IDs and SignalR connection IDs are not published in the roster. Browser Origin is checked on the hub. These checks also apply to WebSocket connections whose original authentication handshake may be old.

Media is peer-to-peer, so participants can learn network connection information about one another through ICE. If direct address exposure is unsuitable, configure a TURN service and `IceTransportPolicy=relay`; that deployment still needs its own verification. Ending a meeting instructs cooperating app clients to close established peer connections. The API is not in the direct media path.

## 9. Local development versus internet calls

The default configuration has no external STUN/TURN servers. This supports the verified local browser scenario without depending on a third-party service. Reliable calls across different networks need a reachable TURN service and valid credentials.

This implementation supports coturn's shared-secret credential scheme. The API generates a temporary username and HMAC password; the shared secret stays on the server. The browser receives credentials valid for 12 hours. One minute before expiry, the app disconnects media and asks the user to reconnect for fresh credentials. See [coturn configuration documentation](https://github.com/coturn/coturn/blob/master/README.turnserver).

Set these environment variables in the API process before starting it. Replace the example host with a TURN server you control. Supply the shared secret through your deployment's secret configuration; the same value must be configured on coturn.

```powershell
$env:WebRtc__StunUrls__0 = 'stun:turn.example.com:3478'
$env:WebRtc__TurnUrls__0 = 'turn:turn.example.com:3478?transport=udp'
$env:WebRtc__TurnUrls__1 = 'turns:turn.example.com:5349?transport=tcp'
$env:WebRtc__TurnSharedSecret = '<secret matching your TURN service>'
$env:WebRtc__IceTransportPolicy = 'all'
$env:WebRtc__MaxPeers = '4'
$env:Room__AllowedOrigins__0 = 'https://meet.example.com'
```

Coturn needs shared-secret authentication (`use-auth-secret` and `static-auth-secret`), an appropriate realm, reachable listener and relay ports, and valid TLS configuration for `turns:`. Configure its network/firewall settings for its actual hosting environment. Supplying an example URL alone does not create a TURN service.

For deployment, serve the app and `/callHub` through the same HTTPS origin/proxy. Configure the actual allowed browser origin and proxy WebSocket upgrades. After provisioning TURN, temporarily use `IceTransportPolicy=relay` and test from two separate networks. Check the selected ICE candidate pair for a relay candidate, and confirm incoming audio energy and decoded video frames. Restore `all` if direct connections are preferred.

The project now includes a local TURN test tool and a public-server configuration generator. The local tool runs Pion TURN on loopback using the same temporary credential scheme as the API. It is a separate test process; Angular and the API still use their existing technologies. The generator prepares coturn files for a Linux server you provide. Neither tool creates a public server automatically.

```powershell
# One-time local tool setup; installs nothing system-wide:
npm.cmd run setup:turn
# With the Angular app running at localhost:4200:
npm.cmd run test:turn
npm.cmd run test:turn:tcp
```

These tests force all media through a relay. They check the selected route, real received audio/video, invalid and expired credentials, controls, ICE restart and cleanup. UDP and TCP results are saved separately as `.angular/cache/webrtc-relay-udp-evidence.json` and `webrtc-relay-tcp-evidence.json`. Read the `routeHistory` entries: `localType` and `remoteType` must be `relay`; `relayProtocol` says `udp` or `tcp`. This is stronger evidence than merely finding a TURN candidate in a list.

The test's private Chrome profiles explicitly enable loopback interfaces for WebRTC. This allows a relay bound only to this computer to be tested without opening it on your network. It does not change your regular browser or application settings.

For your internet server, follow `deployment/coturn/README.md`. The `configure:turn` command generates matching private API/coturn secrets, listener addresses, a bounded relay port range and TLS file paths. It refuses to overwrite an existing configuration. Actual server hosting, DNS, TLS certificates, firewall/NAT rules and two-device testing are still necessary. A localhost relay test cannot establish that another network allows your traffic.

## 10. Limits of this version

- Four simultaneous media participants by default; the configuration is clamped between two and six. Others can remain in attendance while waiting for a media place.
- A three-person call creates three peer connections total; four people create six. Upload and processing work increase with more callers. Larger conferences need an SFU media server and a different media architecture.
- One API instance owns live presence and media endpoints. Running multiple API instances requires distributed coordination and a suitable SignalR hosting/backplane strategy.
- The existing occurrence table has no link to its source schedule. To avoid guessing, any schedule with `OnlineMeetingEnabled` other than `Y` in the same series disables media for that series, including inactive schedule records. A directly created occurrence with no schedules uses its explicit Online/Hybrid series mode. Per-occurrence schedule provenance is a future schema improvement.
- Screen sharing, camera/microphone selection and temporary meeting chat are available. Recording, background effects and server-side media moderation remain future work.
- Local automated verification uses synthetic camera/microphone devices and can exercise both direct media and local TURN relays. Physical hardware, other browser engines, TURN/TLS and calls across separate networks need separate manual validation.
- The app cannot guarantee background-tab or sleeping-device connectivity. A room lease expires after 45 seconds without a heartbeat; rejoin if the room expires.

## 11. Verify and troubleshoot

From the Web directory, with Angular running at port 4200:

```powershell
npm.cmd test -- --watch=false
npm.cmd run test:api
npm.cmd run test:webrtc
npm.cmd run test:browser
npm.cmd run build
```

The API tests clone only the database schema into uniquely named temporary databases. Test users, meetings and attendance go into those databases, which are removed afterwards. The browser harness redirects API and SignalR traffic to the temporary API. It does not create test records in your application database.

`scripts/verify-webrtc.mjs` opens three independent Chrome profiles. It checks actual received audio energy and decoded video frames, simultaneous connection negotiation, mute/unmute, camera restart, listen-only, permission denial, autoplay recovery, ICE restart, departure, rejoin, host completion, attendance and mobile layout. Browser signaling uses long polling in this isolated harness; the API suite separately tests real WebSocket signaling.

Read `.angular/cache/webrtc-evidence.json` after a successful run for media counters. Screenshots are `webrtc-three-callers-desktop.png` and `webrtc-mobile.png` in the same cache folder. Counters increasing in both browsers prove actual exchange; a green connected label alone does not.

| Symptom | What to check |
| --- | --- |
| Join room disabled | Has the host started the meeting? Refresh the meeting details. |
| Permission denied | Allow camera/microphone for this site in the browser; try Listen only. |
| Camera busy | Close other apps using the device, then reconnect it. |
| Room connected but no media | Did both people connect audio/video? Check the tile connection state. |
| Works locally but fails across networks | Configure and verify TURN; check firewall, credentials and HTTPS. |
| Cannot hear a connected caller | Check their mute state, your output volume and the Play audio/video button. |
| Echo | Use headphones; avoid two open microphones/speakers in the same room. |
| Already connected in another tab | Disconnect audio/video in the other tab first. |
| Room expired after sleep | Rejoin the room, then explicitly reconnect audio/video. |
| Invalid media server configuration | Check URL schemes, relay policy and the TURN shared secret on the API. |

## 12. A small learning exercise

Open a meeting in two browser profiles with separate employee accounts. Join both rooms before connecting media. Notice that presence and attendance work first. Connect audio/video and watch the remote tile appear. Turn your camera off, then back on: the same call continues with a new camera track. Disconnect only audio/video: the roster still shows you present. Finally leave the room and compare the saved attendance visits.

This exercise shows the three independent concerns in the project: meeting access, live room attendance and browser media transport.

After ending the meeting, choose **Review attendance** in the room or on the meeting details page. Expand a person's saved record to see each visit and its duration. The review adds the separate visits rather than counting the entire span between the first join and last departure. Open visits use the last verified heartbeat. Organizers and assigned hosts can review the meeting roster; other participants see their own records. A participant with no attendance record is shown as **Not recorded**, rather than being automatically marked absent.

## 13. Screen sharing, chat and external guests

Screen sharing sends a display-capture video track in the same peer connection in place of the camera track. The browser asks you to choose a surface for each share. Microphone audio continues, but computer audio is not included. Stopping share keeps the camera off until you choose to enable it. Camera and microphone settings replace input tracks while preserving your mute choice.

Meeting chat travels through SignalR. Audio/video still travels through WebRTC. Chat is plain text and keeps the last 100 messages in memory while the room is occupied; it clears when everyone leaves or the API restarts. Decisions belong in Minutes.

An organizer can create a single-use guest invitation. The guest opens the link, chooses Open my invitation, then receives a separate short-lived guest session. The guest uses /guestHub; employees use /callHub. Both connect to the same permitted room and exchange media in the same mesh. A guest gets no employee account and cannot browse the workspace or end the meeting. Replacing or revoking the invitation invalidates its old sessions. Guest visits are retained separately from employee attendance.

Try npm.cmd run test:guests for the isolated guest/employee browser workflow over the actual local WebSocket proxy, and see help manual chapters 45, 48 and 49 for illustrated steps.
