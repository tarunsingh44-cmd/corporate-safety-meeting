---
title: SafetyMeet Technical Documentation
subtitle: Technology, architecture, working flows, real-time communication (SignalR and WebRTC), security, data, quality and operations.
audience: Management, IT and software developers
edition: Version 1.0 · December 2026
product: Corporate Safety Meeting (SafetyMeet), local-network edition
---

[[TOC]]

# 1. Purpose and scope

This document explains how SafetyMeet is built and how it works inside: the technologies used, the architecture, the main working flows, the real-time parts (SignalR and WebRTC video), security, data storage, quality assurance and day-to-day operation. It is written for managers who need an overview and for IT staff and developers who will run or extend the system. The user manual (SafetyMeet User Manual) describes the screens.

## What the system does

| Area | Capabilities |
|---|---|
| Meeting planning | One-page planning of one-off and repeating meetings; series, schedules, repeat rules and participant lists; default lists per series; facilities. |
| Before the meeting | Agenda with presenters and timing; invitations with revisions; in-app inbox and email; automatic reminders; external guest links. |
| During the meeting | Browser video meetings (audio, video, screen sharing, room chat); live presence and attendance; agenda progress; roll call for in-person meetings. |
| After the meeting | Attendance review and corrections; minutes with approval and locked revisions; action items with owners, due dates and overdue notices; reports and CSV exports. |
| Incidents | Reporting, facility-scoped review, Open → Under review → Closed with outcome, history and review meetings. |
| Collaboration | Facility chat channels, announcements, direct messages and private groups; images and malware-checked documents; mentions, notifications and retention. |
| Insights and administration | Meeting insights; employee directory; sign-in accounts and roles; facility structure. |

# 2. Technology stack

| Layer | Technology | Version / notes |
|---|---|---|
| Web front end | Angular (TypeScript, RxJS, signals) | Angular 21.2, TypeScript 5.9, RxJS 7.8 |
| Real-time client | @microsoft/signalr | 10.0 (WebSockets) |
| Video | WebRTC (browser built-in) | Peer-to-peer audio, video and screen sharing; optional STUN/TURN |
| Back end | ASP.NET Core Web API (C#) | .NET 8 |
| Real-time server | ASP.NET Core SignalR | Built into ASP.NET Core 8 |
| Data access | Entity Framework Core + Npgsql | 8.0.11; raw SQL for performance-sensitive queries |
| Database | PostgreSQL | 18; 66 tables; triggers for the email outbox |
| Image handling | SkiaSharp | Image re-encoding for chat images |
| Document safety | Microsoft Defender (MpCmdRun) or ClamAV | Scans chat documents before they can be downloaded |
| API description | Swashbuckle (Swagger) | Development only |
| Unit tests | Vitest + jsdom | 330 tests (Angular) |
| API tests | Node.js test runner | 393 contract tests on a disposable database |
| Browser tests | Headless Chrome (DevTools protocol) | Real browser walkthroughs, including real WebRTC calls with simulated cameras |

> **Note:** The application uses no paid or cloud services. Email, TURN relays and document scanning are optional and configurable.

# 3. Architecture

## Overview

SafetyMeet is a classic three-tier web application with a real-time layer:

- **Browser** — the Angular single-page application runs in Chrome or Edge on desktops and phones.
- **Web API** — an ASP.NET Core 8 service exposes REST endpoints (JSON) and SignalR hubs (WebSockets), applies all business rules and security, and runs background workers.
- **Database** — PostgreSQL stores all records. The API connects with a least-privileged login.
- **Media** — audio and video do not pass through the server: they flow directly between browsers with WebRTC (or through a TURN relay when needed).

![System architecture.](technical-assets/architecture.png)

## Code organisation

| Part | Location | Contents |
|---|---|---|
| Web application | `CorporateSafetyMeeting.Web` | 14 feature areas (dashboard, planning, meetings, participants, invitations, my-work, incidents, facilities and chat, employees, guests, insights…), shared `core` services, guards and interceptors. Pages load on demand (lazy modules). |
| Web API | `CorporateSafetyMeeting.API` | 29 controllers, 55 service classes, 3 SignalR hubs and background workers, EF Core data contexts, request and response models. |
| Database updates | `CorporateSafetyMeeting.API/Database` | `000-baseline.sql`, `000-reference-data.sql` and numbered updates `001`–`020`, applied and recorded by `npm run db:update`. |
| Tests and tools | `CorporateSafetyMeeting.Web/scripts` | API contract tests, browser walkthroughs, database tools, document builders. |
| LAN hosting | `CorporateSafetyMeeting.Web/deployment/lan` | Start/stop scripts, certificate and firewall helpers. |

## Deployment on the local network

| Component | Address / port | Notes |
|---|---|---|
| Web application + proxy | `https://<host-ip>:8443/CorporateSafetyMeeting.Web/` | Serves the Angular app over HTTPS with the company certificate and forwards `/api` and the SignalR hubs to the API. |
| Web API | `https://localhost:7003` (loopback only) | Not reachable from other computers directly. |
| PostgreSQL | `localhost:5432` | Application login `safetymeet_app` (read/write data only, cannot change the schema). |

Other computers trust the host's certificate (a one-time install). HTTPS is required because browsers only allow the camera and microphone on secure pages.

# 4. The web application (front end)

## Structure

- **Feature modules** group the pages of one area and are loaded only when first opened. This keeps the first download small (about 428 kB).
- **Services** in `core/services` wrap each API area (meetings, planner, incidents, my-work…) and return typed observables.
- **Signals** hold page state, so pages update precisely when data changes. Pages keep their content while reloading instead of blanking.
- **Guards** protect routes by sign-in and role, and explain a refusal instead of failing silently.
- **Interceptor** sends the session cookie and the anti-forgery (CSRF) token with every request and handles an expired session.
- **Route titles** name every page in the header and the browser tab.

## User experience

- The menu is organised by task: Workspace (Overview, Inbox, My action items, Chat, Incidents), Meetings (Meeting setup, Insights) and Administration, with a prominent **Plan a meeting** button.
- The Overview loads one page of 20 meetings at a time with server-side filtering, views and counts.
- The meeting page shows the journey **Prepare → Meet → Follow up** and highlights the current stage.
- Badges for unread inbox messages and open or overdue tasks refresh every minute.
- The layout is responsive (desktop, tablet, phone), keyboard accessible, and respects reduced-motion settings.

# 5. The Web API (back end)

## Layers

1. **Controllers** receive HTTP requests, validate the request model and call a service.
2. **Filters** apply cross-cutting rules: request validation, the meeting access check, and the audit actor (who made the change).
3. **Services** hold the business rules. Each change runs in a database transaction, takes the necessary locks, checks versions and writes history.
4. **Data contexts** (EF Core): the application context, the authentication context and the facility/chat context, all on the same PostgreSQL database.

Every response has the same shape — `{ success, message, data, errors }` — so the web application can show a clear message for any outcome.

## The path of a request

![What happens to every request, and where it can be stopped.](technical-assets/request-flow.png)

| Response | Meaning |
|---|---|
| 200 | Done; `data` holds the result. |
| 400 | The input is invalid; `errors` lists what to fix. |
| 401 | Not signed in, or the session expired. |
| 403 | Signed in, but this role may not do it. |
| 404 | Not found — also used when the record exists but belongs to someone else, so nothing leaks. |
| 409 | Someone changed the record since it was opened, or the action conflicts with its state. |
| 429 | Too many sign-in attempts; wait and retry. |

## Who may do what

Access is checked in three explicit ways:

- **Role policies** on every endpoint: *Workspace* (any signed-in employee), *Planner* (organizers and administrators), *Administrator*, *Room* and *GuestOnly*. Endpoints that state nothing fall back to administrators only.
- **Meeting scope declarations** (`[MeetingScope]`) on controllers say which route value identifies which meeting record; the access filter checks that the caller manages or attends that meeting before the action runs.
- **Service checks** repeat the rule after the database rows are locked, so a change in between cannot slip through. Organizers manage the series they created; incident visibility follows the facility tree.

# 6. Real-time communication with SignalR

SignalR keeps a WebSocket connection open between each browser and the API, so the server can push changes instantly (presence, chat messages, typing indicators) and relay call set-up messages.

| Hub | Used by | Main messages |
|---|---|---|
| `/callHub` | Meeting room (employees) | `JoinMeeting`, `Heartbeat`, `LeaveMeeting`, `JoinMedia`, `LeaveMedia`, `SetMediaState`, `SetPresentationState`, `SendChat`, `ChatHistory`, `SendMediaSignal` |
| `/guestHub` | Meeting room (external guests) | The same room protocol, limited to the guest's one meeting |
| `/facilityChatHub` | Chat | `ViewChannel` (who is looking at a channel), `SetTyping`; the server pushes new messages, edits, reactions and notifications |

## How the hubs are protected

- Only signed-in users (or a valid guest session) can connect; the connection is closed when the session expires.
- Every call is checked against the meeting: the user must be a participant (or organizer) of a meeting that is in progress.
- Messages are limited to 96 KB and one call at a time per connection; chat text is limited and treated as text (never as HTML).
- `SendMediaSignal` relays call set-up data only between two people in the same meeting room.
- Room presence is refreshed by heartbeats. When a browser disappears, its presence and attendance visit are closed by the room maintenance worker.

## What runs in memory

Live room state (who is connected, media state, room chat) is kept in memory in the API for speed, while attendance visits are written to the database. The room chat is intentionally temporary: the latest 100 messages stay while people are connected. Decisions belong in the minutes.

# 7. Video meetings with WebRTC

## How a call is set up

WebRTC is built into the browser. The server's role is only to introduce the participants to each other (signalling); the audio, video and screen sharing then travel directly between the browsers, encrypted.

![How two browsers connect: signalling through the CallHub, then direct encrypted media.](technical-assets/webrtc.png)

1. Each participant opens the meeting room and **joins** through the CallHub. Presence and an attendance visit start.
2. Choosing **Connect camera & mic**, **Audio only** or **Listen only** calls `JoinMedia`. The API returns the list of people already in the call and the ICE server settings (STUN/TURN, when configured).
3. The browsers exchange an **SDP offer and answer** (which codecs and media each side will send) through `SendMediaSignal`.
4. They exchange **ICE candidates** (possible network routes) the same way and pick the best route.
5. Media flows **directly** between the browsers, encrypted with DTLS-SRTP. If a direct route is blocked, it flows through a **TURN relay**.

## Terms

| Term | Meaning |
|---|---|
| Signalling | Exchanging set-up messages between browsers; done over SignalR. |
| SDP offer / answer | Description of the media each browser can send and receive. |
| ICE candidate | One possible network route between two browsers. |
| STUN | A service that tells a browser its public address; helps direct routes through routers. |
| TURN | A relay server for media when no direct route works (strict firewalls, different networks). |
| DTLS-SRTP | The encryption used for WebRTC media. |
| Mesh | Each participant sends media to every other participant. |
| SFU | A media server that forwards streams; needed for large meetings (not used in this version). |

## Relay (TURN) credentials

When TURN servers are configured, the API issues short-lived credentials per user using the standard TURN REST scheme: the username is `expiry:employeeId` and the password is an HMAC-SHA1 of it with a shared secret that never leaves the server. Credentials expire after 12 hours. The ICE policy can force all media through the relay (`relay`) to hide participants' network addresses from each other.

## Capacity and scaling

- The room uses a **mesh**: with 3 people there are 3 connections, with 4 people 6. The default limit is **4 people with audio/video** per room (configurable from 2 to 6); more people can still attend the room without media.
- On the local network no external service is needed. Across the internet a TURN server is required for reliable calls.
- Larger meetings (10+ cameras) would need an SFU media server; this is listed in the roadmap.
- Audio and video are **never recorded** or stored on the server.

## Attendance from the meeting room

Attendance is measured from real presence in the room: each visit is stored as an interval (join to leave or last heartbeat). Total minutes exclude time away, and reconnecting browser tabs count once. For in-person meetings the host's roll call creates the records, and organizers can review and correct outcomes afterwards with a reason.

# 8. Main working flows

## Meeting life cycle

![Meeting states and the actions that move between them.](technical-assets/lifecycle.png)

## Planning a meeting (one page)

When an organizer selects **Create meeting** on Plan a meeting, the API in **one transaction**:

1. creates the series (title, type, mode, facility) with a code prefix;
2. creates the schedule (date, times, time zone, place);
3. creates the repeat rule, when there is one;
4. stores the default participant list (host and participants);
5. generates the meetings (one, or every date of the repeat rule) and adds the people to each.

If any step fails, nothing is saved. Never-ending series are topped up daily to cover a rolling year.

## Invitations and notifications

- An invitation is a snapshot of the meeting details. Publishing again after a change creates a new **revision** and tells recipients what changed.
- Messages appear in each recipient's **Inbox**; replies (accept, tentative, decline) are recorded per revision.
- Email uses an **outbox**: database triggers queue an email for each invitation, reminder or notice, and a background worker sends them (SMTP) or saves them locally (pickup mode for the local network). Delivery status is visible per meeting.
- Personal **notices** are created when an action is assigned, when it becomes overdue, and when minutes are approved.

## Minutes and action items

- Minutes are drafted, then **approved**; approved minutes are locked, and an administrator can reopen them with a reason. Every version is kept.
- Action items carry owner, due date, priority and status (Open → In progress → Completed or Cancelled). Every change records who made it, and edits carry a version so two people cannot overwrite each other.

## Incidents

Reports are scoped by **facility**: administrators see all; organizers see reports of their facilities and everything below them; everyone sees reports they filed or are named in. Status moves Open → Under review → Closed, closing records the outcome, and every change is written to `IncidentHistory`. A review meeting can be created from a report; it belongs to the report's facility and moves the report to Under review.

# 9. Data and database

![Main groups of tables.](technical-assets/data-model.png)

## Principles

- **One PostgreSQL database**, 66 tables, organised in the groups above.
- **Time** is stored in UTC for events (created, started, ended); scheduled times are stored as local clock times together with the meeting's time zone, so daylight-saving changes are handled correctly.
- **History is kept**: meeting audit log, invitation revisions, minutes versions, attendance corrections, incident history, facility audit and chat revisions. Records are archived or cancelled rather than deleted.
- **Optimistic concurrency**: editable records carry a version; a stale save returns 409 instead of overwriting.

## Database updates

The schema is built and updated from files in source control:

| File | Purpose |
|---|---|
| `000-baseline.sql` | The original schema, used only for a brand-new database. |
| `000-reference-data.sql` | Starter lookup values (statuses, roles, modes, priorities, frequencies, meeting types). |
| `001` … `020` | Numbered updates, each written to be safe to run again. |

`npm run db:update` applies missing updates and records each one, with a checksum, in the `SchemaMigration` table. `npm run db:status` lists what is applied, and `npm run db:create` builds a new database. The API refuses to start against a database that lacks an update and names the missing one.

## Concurrency

- Each change runs in a **transaction**; related rows are locked in a fixed order (series → meeting → item) so simultaneous saves cannot deadlock.
- Company-wide **write locks** are taken in shared mode by ordinary saves (which run side by side) and in exclusive mode only for rare structural changes (archiving an employee, changing accounts or the facility structure).

# 10. Background processing

| Worker | What it does |
|---|---|
| Meeting clock | Ends meetings left running 4 hours after their end, creates overdue-action notices once per due date, and tops up never-ending series daily. |
| Email worker | Sends or saves queued emails from the outbox, with retries. |
| Automatic reminders | Delivers scheduled meeting reminders on time, re-checking the organizer's authority. |
| Room maintenance | Closes presence of browsers that stopped sending heartbeats. |
| Chat worker | Applies retention policies, removes unused images and deleted files, and drains the file-deletion queue. |

# 11. Security

| Topic | How it is handled |
|---|---|
| Sign-in | Username and password; passwords hashed with PBKDF2 (ASP.NET Core Identity hasher, 210,000 iterations). New and reset accounts must choose their own password. |
| Sessions | Server-side sessions in the database behind an encrypted, HTTP-only, Secure, SameSite=Strict cookie, valid 8 hours. Archiving an employee or resetting a password revokes sessions immediately. |
| Cross-site request forgery | Every changing request must carry an anti-forgery token (`X-CSRF-TOKEN`) that matches the session. |
| Brute force | Sign-in, first-run setup and password changes are rate-limited; failed attempts lock the account temporarily. |
| Authorization | Role policies on every endpoint, meeting scope checks, service checks after row locks; other people's records answer 404. |
| Sensitive data | Incident injury details are limited by facility; the employee picker shows departments only to planners. |
| Database | The API uses a login that can read and write data but cannot change the schema; the owner login is used only for updates. |
| Secrets | Connection strings and keys are stored in .NET user-secrets or environment variables, never in source files. Encryption keys for cookies are persisted so sessions survive a restart. |
| Transport | HTTPS on the network; the API listens on loopback only. |
| Guests | Guest links carry a random token stored only as a hash; a guest can join only their one meeting. |
| Files | Chat images are re-encoded; documents are size- and type-checked and scanned for malware before download. |
| Video | Media is encrypted end to end between browsers (DTLS-SRTP) and not recorded. |
| Audit | Who changed what, and when, is recorded for meetings, attendance, minutes, actions, incidents, facilities and chat moderation. |

# 12. Quality assurance

| Test layer | What it covers | Size |
|---|---|---|
| API contract tests | Every endpoint against a disposable PostgreSQL database built from the source files: rules, permissions, validation, concurrency races, locks, schema checks. | 393 tests |
| Unit tests | Angular pages and services (Vitest). | 330 tests |
| Browser walkthroughs | Real Chrome against the running app: planning, setup pages, participants, lifecycle, accounts, overview, my action items, roll call, incidents, agenda progress, chat and real WebRTC calls with simulated cameras (including screen sharing and three-person calls). | 12+ scripted journeys |
| Build checks | Production build with size budgets (initial bundle and per-page styles). | Every change |

Tests never touch live data: each run creates its own temporary database and removes it afterwards.

# 13. Operations

## Day-to-day

| Task | Command (from `CorporateSafetyMeeting.Web`) |
|---|---|
| Start after a restart | Double-click `deployment\lan\Start SafetyMeet LAN.cmd` |
| Stop the web server | Double-click `deployment\lan\Stop SafetyMeet LAN.cmd` |
| Apply database updates | `npm run db:update` |
| Check database updates | `npm run db:status` |
| Rebuild and restart the API | `powershell -File .\deployment\lan\Start-Lan.ps1 -BuildApi` |
| Run all tests | `npm test -- --watch=false` and `npm run test:api` |

Logs are written to `.local-tools/lan-host/` (`api.log`, `api-error.log`, `web.log`). Back up the database with `pg_dump` before every update; restore with `pg_restore`.

## Main settings

| Setting | Purpose |
|---|---|
| `ConnectionStrings:DefaultConnection` | Database connection for the API (least-privileged login). |
| `Email:Mode`, `Email:Host`, `Email:Port`, `Email:FromAddress` | `Pickup` (save locally), `Smtp` (send) or `Disabled`; SMTP server details. |
| `WebRtc:MaxPeers`, `WebRtc:StunUrls`, `WebRtc:TurnUrls`, `WebRtc:TurnSharedSecret`, `WebRtc:IceTransportPolicy` | Video capacity and STUN/TURN relay configuration. |
| `Meetings:AutoEndAfterHours`, `Meetings:EnforceStartWindow`, `Meetings:OverdueNotices` | Meeting clock rules. |
| `FacilityChat:DocumentScanner`, `FacilityChat:StorageDirectory` | Document scanning (`Defender` or `ClamAv`) and file storage. |
| `Room:AllowedOrigins` | Browser addresses allowed to open the meeting room connection. |

# 14. Limits and roadmap

| Current limit | Recommended next step |
|---|---|
| Hosted on one office computer with the development web server. | Serve a production build behind IIS or a reverse proxy on a server; run the API as a Windows service. |
| Live room state is in the memory of one API process. | Keep one API instance, or move room state to a shared store (e.g. Redis backplane) before running several. |
| Video mesh up to 4 (max 6) cameras per room. | Add an SFU media server for large meetings. |
| Works on the local network; no TURN or real email configured. | Configure a company TURN server and SMTP to support remote staff and email delivery. |
| Manual backups. | Scheduled `pg_dump` backups with off-machine copies and a restore test. |
| No central monitoring. | Health endpoint monitoring and log collection. |
| The Facilities and Chat pages are very large. | Split them into smaller components. |

# 15. Glossary

| Term | Meaning |
|---|---|
| SPA | Single-page application: the browser loads the app once and then exchanges data with the API. |
| REST API | The web service the app calls over HTTPS, exchanging JSON. |
| SignalR | ASP.NET Core library for real-time messages over WebSockets. |
| WebRTC | Browser technology for real-time audio, video and screen sharing. |
| EF Core | Entity Framework Core, the .NET library that maps C# objects to database tables. |
| Transaction | A group of database changes that are saved together or not at all. |
| CSRF | Cross-site request forgery, an attack prevented by the anti-forgery token. |
| Outbox | A table of pending emails that a background worker sends, so emails are never lost if the mail server is down. |
| Least privilege | Giving each login only the rights it needs. |
