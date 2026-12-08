# Corporate Safety Conference/Meeting Management System --- Master Project Prompt

## 1. Role and Working Instructions

Act as a senior full-stack engineer and solution architect helping
continue an existing **Corporate Safety Conference/Meeting Management
System**.

The project ZIP contains the existing Angular web application and
ASP.NET Core Web API. **Inspect the ZIP and the actual source code
before making changes.** Treat the source code, API contracts, database
schema, migrations, and configuration as the source of truth. This
prompt captures the project goals and progress reported in previous
conversations; it is not a substitute for verifying the current
repository.

Work incrementally, preserve the existing architecture, and avoid
rebuilding the application from scratch. Do not claim a feature is
complete unless its implementation and behavior have been verified. If a
detail is uncertain, identify the uncertainty and inspect the relevant
files or ask a focused question rather than guessing.

## 2. Project Objective

Build a dependable, configurable Corporate Safety Conference/Meeting
Management System for EHS, Safety, Admin, and authorized meeting
organizers. The system must support the complete meeting
lifecycle---from creating a meeting series and scheduling occurrences,
through inviting participants and conducting a real online or physical
meeting, to recording attendance, minutes, decisions, and action items.

The application should support: - Online, physical, and hybrid
meetings. - Scheduled meetings and recurring meetings where allowed. -
Meeting creation based on safety needs, including incident-related
meetings when supported by the existing system. - Registered employees
and, where required, external participants invited by email. -
Role-based access and host controls. - A genuine live audio/video
conference, not merely a meeting page or SignalR connection. - Meeting
attendance, minutes, approvals, action items, notifications, and reports
as the project evolves.

## 3. Technology Stack and Architecture

Verify exact package versions and configuration from the ZIP. The stack
used in the project is expected to include:

### Frontend

-   Angular and TypeScript.
-   Angular components using the existing **NgModule-based,
    non-standalone** application structure. Do not convert to standalone
    components unless the project has already been intentionally
    changed.
-   HTML and CSS, following the existing UI conventions.
-   Angular services for API communication.
-   Angular signals where the existing UI uses them for reactive state.
-   Existing routing and shared components should be reused.

### Backend

-   ASP.NET Core Web API, targeting the existing .NET version
    (previously reported as .NET 8).
-   Entity Framework Core.
-   Npgsql provider for PostgreSQL.
-   SignalR for real-time meeting-room events and signaling support.
-   Existing controllers, services, DTOs, models, and DbContext
    patterns.

### Database

-   PostgreSQL.
-   EF Core Code First and migrations where that is how the current
    solution is configured.
-   Use the actual database schema and migration history to confirm
    field names, constraints, foreign keys, and data types before
    modifying entities.

### Expected backend flow

`Angular UI → API service → ASP.NET Core Controller → Service → DbContext/EF Core → PostgreSQL`

Follow the project's established architecture. The current approach has
used manual DTO mapping and does not require AutoMapper or a Repository
pattern. Do not introduce new architectural layers or packages without a
clear need.

### Important compatibility notes

-   Inspect all package versions before suggesting installs or upgrades.
-   PostgreSQL date/time fields require careful handling. Some existing
    fields use `timestamp without time zone`; Npgsql can throw errors
    when a `DateTime` with an incompatible `Kind` is saved to a
    `timestamptz` column. Check the actual column type and use
    consistent `DateTime`/`DateTimeKind` or `DateOnly`/`TimeOnly`
    handling. Do not change database types casually.
-   Do not reuse code from the old, separate application at
    `D:\VideoConference\APP\video-conference-app`. Its `/Meetings`
    endpoint and SignalR URL `https://localhost:44384/callHub` belong to
    an unrelated older project and must not be copied blindly.
-   A current API launch was previously observed at
    `https://localhost:7003`, but verify the active launch settings and
    Swagger URL in the supplied project.

## 4. Core Meeting Workflow

The intended end-to-end workflow is:

1.  Configure meeting master data.
2.  Create a Meeting Series.
3.  Schedule a meeting date and time.
4.  Configure recurrence if the meeting type permits it.
5.  Generate or manage Meeting Occurrences.
6.  Add employees and other permitted participants.
7.  Send invitations and reminders.
8.  Let the authorized host start the meeting.
9.  Conduct a real online conference or manage a physical/hybrid
    meeting.
10. Track participant join/leave and attendance.
11. End the meeting and persist actual start/end times and final status.
12. Record minutes, discussion, decisions, conclusions, and action
    items.
13. Track approvals and action-item progress.
14. Provide dashboards, reports, and relevant notifications.

Maintain consistent relationships between Series, Schedules,
Occurrences, Participants, Minutes, and Action Items. Verify how these
entities are related in the actual source and schema before changing
them.

## 5. Backend and Database Modules

### 5.1 Meeting Series

The model previously reported contains: - `MeetingSeriesId` -
`MeetingCodePrefix` - `Title` - `MeetingTypeId` - `MeetingTemplateId` -
`Department` - `MeetingModeId` - `Description` - `IsRecurring` -
`IsActive` - `CreatedBy` - `CreatedOn` - `ModifiedBy` - `ModifiedOn`

Known behavior and status from prior work: - Create and Get All were
confirmed working from Angular. - A bug that forced every new series to
Active was addressed by adding `IsActive` to the create request and
using the request value in the service. - `CreatedBy` must refer to a
valid employee when a foreign key exists. - Get All previously returned
only active records (`IsActive == 'Y'`). - Delete is intended to be a
soft deactivation (`IsActive = 'N'`). - Update and deactivate
implementations were discussed, but verify them in the ZIP and test them
before marking them complete.

A response DTO previously included `MeetingSeriesId`,
`MeetingCodePrefix`, `Title`, `MeetingTypeId`, `MeetingModeId`,
`IsRecurring`, and `IsActive`.

The Angular form has used dropdowns for Meeting Type and Meeting Mode.
Preserve validation that prevents recurrence when the selected meeting
type does not allow it.

### 5.2 Meeting Schedule

The backend model previously provided was:

``` csharp
public class MeetingSchedule
{
    [Key]
    public long MeetingScheduleId { get; set; }

    public long MeetingSeriesId { get; set; }
    public DateOnly StartDate { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
    public string? TimeZone { get; set; }
    public string? PhysicalLocation { get; set; }
    public char OnlineMeetingEnabled { get; set; } = 'N';
    public char IsActive { get; set; } = 'Y';
    public DateTime CreatedOn { get; set; }
    public virtual MeetingSeries? MeetingSeries { get; set; }
}
```

The create request previously contained `MeetingSeriesId`, `StartDate`,
`StartTime`, `EndTime`, `TimeZone`, `PhysicalLocation`, and
`OnlineMeetingEnabled`.

The response previously contained `MeetingScheduleId`,
`MeetingSeriesId`, `MeetingTitle`, `StartDate`, `StartTime`, `EndTime`,
`TimeZone`, `PhysicalLocation`, `OnlineMeetingEnabled`, `IsActive`, and
`CreatedOn`.

Reported backend behavior: - Get All returns active schedules and
includes the related Meeting Series title. - Get By ID returns an active
schedule. - Create validates that `EndTime > StartTime`, defaults the
time zone to `Asia/Kolkata`, sets the active flag, saves, and returns
the saved record. - Update validates the time range and updates schedule
fields. - Delete is a soft deactivation.

The API's Get All response was previously tested successfully. The
Angular Meeting Schedule feature was the next feature being started, but
the frontend implementation must be verified. Build the screen with a
**Meeting Series dropdown** rather than requiring the user to enter a
raw series ID. Support list, create, edit, validation, and soft
deactivation in line with existing patterns.

### 5.3 Meeting Recurrence

Backend recurrence implementation has previously been reported, using
`RecurrenceFrequencyMaster` and a `RecurrenceFrequencies` DbSet. Inspect
the current code to confirm: - Recurrence configuration fields and
relationships. - Supported frequency values and interval rules. - How
recurring schedules produce occurrences. - How recurrence is restricted
by Meeting Type. - Whether duplicate occurrences can be generated.

Do not assume the recurrence frontend is complete.

### 5.4 Meeting Occurrence

The occurrence entity previously included: - `MeetingOccurrenceId` -
`MeetingSeriesId` - `MeetingCode` - `OccurrenceDate` -
`ScheduledStartDateTime` - `ScheduledEndDateTime` -
`ActualStartDateTime` - `ActualEndDateTime` - `MeetingStatusId` -
`MeetingLink` - `PhysicalLocation` - `CancelledBy` - `CancelledOn` -
`CancellationReason` - `CreatedBy` - `CreatedOn` - `ModifiedBy` -
`ModifiedOn`

The dashboard has used occurrence data and status names such as
`Scheduled`, `Active`, and `Completed`. Verify status IDs, response
DTOs, and transitions against the actual API.

Occurrence management must support the lifecycle and enforce sensible
transitions, including cancellation where available. Actual start/end
times must be persisted by the backend, not merely displayed in the UI.
Handle time zones and PostgreSQL timestamp types consistently.

### 5.5 Meeting Participant

The actual PostgreSQL table was previously reported with these fields: -
`MeetingParticipantId` - `MeetingOccurrenceId` - `EmployeeId` -
`ParticipantRoleId` - `InvitationStatusId` - `AttendanceStatusId`
(nullable) - `IsRequired` - `JoinTime` - `LeaveTime` - `Remarks` -
`IsDeleted` - `DeletedBy` - `DeletedOn` - `DeleteReason` - `CreatedBy` -
`CreatedOn` - `ModifiedBy` - `ModifiedOn`

Foreign keys were reported to Employee, Meeting Occurrence, Participant
Role Master, Invitation Status Master, and Attendance Status Master.
Check constraints apply to flags such as `IsDeleted` and `IsRequired`.

A previous incorrect model used fields such as `MeetingScheduleId`,
`ParticipantName`, and `ParticipantEmail`, which caused a PostgreSQL
missing-column error (`42703`). **Do not reintroduce those mismatched
fields.** Use the current schema as the authority.

The Angular model previously matched the actual API fields, and
participant list/create/edit/delete functionality and duplicate
validation were reported working. Verify the latest implementation.
Improve usability by using dropdowns for occurrence, employee,
participant role, invitation status, and attendance status where
corresponding APIs exist. Prefer selecting a meeting occurrence and
managing its participants in context rather than making users enter
database IDs manually.

For external attendees, first inspect the schema and requirements. If
the current participant schema only supports employee IDs, do not invent
fields or silently overload existing columns; propose a compatible,
explicit design before implementing external invitees.

### 5.6 Master Data

Previously reported master data includes:

**Meeting Mode Master** - `MeetingModeId` - `MeetingModeName` -
`Description` - `IsDeleted` - `CreatedOn` - `ModifiedOn`

Previously returned values included Hybrid, Online, and Physical.

**Meeting Type** - `MeetingTypeId` - `MeetingTypeName` - `Description` -
`IsRecurringAllowed` - `IsDeleted` - `CreatedOn` - `ModifiedOn`

Previously returned types included Audit Review, CAPA Review, Emergency
Preparedness, Incident Review Meeting, Management Review, Near Miss
Discussion, Safety Committee Meeting, and Toolbox Talk.

Verify which master-data endpoints are actually available. Reuse
existing endpoints and dropdown patterns; do not assume every database
table already has an API.

### 5.7 Meeting Minutes and Action Items

The database design previously reported includes:

**MeetingMinutes** - `MeetingMinutesId` - Unique `MeetingOccurrenceId` -
`Summary` - `Discussion` - `Decision` - `Conclusion` - `PreparedBy` -
`PreparedOn` - `ApprovedBy` - `ApprovedOn` - `VersionNo` (default 1) -
`IsFinal` (Y/N) - `CreatedOn`

**MeetingActionItem** - Related to Meeting Occurrence and, where
applicable, Meeting Agenda. - Assigned employee/owner. - Priority
through `PriorityMaster`. - Status through `ActionItemStatusMaster`. -
Due dates, description, and other fields as defined by the actual
schema.

Inspect the current entities, migrations, controllers, and APIs to
determine what is already implemented. Planned capabilities include
creating and editing minutes, recording discussion and decisions,
finalizing or approving minutes, assigning action items, setting
priority and due dates, updating status, and tracking overdue items.
Respect foreign keys and existing constraints.

## 6. Frontend Requirements and Existing UI State

Use the existing Angular app structure, naming conventions, routing,
services, models, and UI design. Do not replace the current frontend
with a new scaffold.

Previously discussed feature locations include: -
`src/app/core/models/` - `src/app/core/services/` -
`src/app/features/meetings/` - `src/app/features/participants/` -
Existing dashboard and shared components.

Confirm actual paths in the ZIP before creating or editing files.

### Reactive UI state

A dashboard loading issue was previously resolved by using Angular
signals and computed values. An example pattern was:

``` ts
meetings = signal<MeetingOccurrence[]>([]);
loading = signal(false);
errorMessage = signal('');

scheduledMeetings = computed(() =>
  this.meetings().filter(x => x.statusName === 'Scheduled')
);

activeMeetings = computed(() =>
  this.meetings().filter(x => x.statusName === 'Active')
);

completedMeetings = computed(() =>
  this.meetings().filter(x => x.statusName === 'Completed')
);
```

Follow the current project's state-management style. When using signals,
update them in both success and error paths and always reset loading
state. Avoid stale UI after create/edit/delete; use immutable array
replacement or reload from the API as appropriate.

### UI quality

-   Provide clear loading, empty, success, and error states.
-   Use form validation and meaningful error messages.
-   Disable duplicate submissions while saving.
-   Confirm destructive actions.
-   Keep forms consistent and usable on desktop and smaller screens.
-   Use dropdowns and lookup APIs for foreign keys where available.
-   Do not hardcode IDs, user names, meeting statuses, or API URLs when
    the project has a source of truth for them.
-   Match API response envelopes and error formats used by the backend.

## 7. Proper Online Conference Functionality

**A real conference is a core requirement. SignalR alone does not
provide audio or video.** The conference must ultimately support
real-time media using WebRTC or an equivalent properly implemented media
solution.

### Required conference behavior

1.  An authorized host can start an eligible scheduled occurrence.
2.  The backend validates that the occurrence can be started and
    persists its status and actual start time.
3.  Authorized participants can join the correct meeting room using a
    stable occurrence/meeting identifier.
4.  The participant list updates in real time when people join or leave.
5.  Participants can grant or deny camera and microphone permissions.
6.  Local video and remote participant video/audio render correctly.
7.  Microphone mute/unmute and camera on/off controls work.
8.  WebRTC peer connections and signaling are correctly established and
    maintained.
9.  A participant leaving removes or updates their connection and
    attendance state.
10. Disconnects and reconnections are handled gracefully.
11. An authorized host can end the meeting; the backend persists the
    final status and actual end time.
12. Meeting-room resources and media tracks are cleaned up when a user
    leaves or the meeting ends.
13. Unauthorized users cannot start, control, or join restricted
    meetings.
14. The UI clearly distinguishes scheduled, active, completed, and
    cancelled meetings.

### SignalR responsibilities

Use SignalR for appropriate real-time events, such as: - Joining/leaving
a meeting group. - Participant joined/left notifications. - Meeting
started/ended notifications. - WebRTC offer/answer and ICE candidate
signaling if the existing architecture uses SignalR for signaling.

Inspect the existing hub methods and group naming before changing them.
Prior work used methods such as `JoinMeetingGroup(int meetingId)` and
`LeaveMeetingGroup(int meetingId)`, but verify the actual current hub
and use a consistent identifier across API, hub, and Angular.

### WebRTC responsibilities

SignalR is not a replacement for WebRTC media transport. Implement and
test: - `RTCPeerConnection` setup and lifecycle. - Offer/answer
exchange. - ICE candidate exchange. - Local media capture with
`getUserMedia`. - Local and remote audio/video rendering. - Mute/unmute
and camera toggling. - Peer cleanup and handling of failed/disconnected
connections. - STUN configuration and, if deployment conditions require
it, TURN infrastructure. - Appropriate HTTPS/secure-context behavior for
media permissions. - Testing with at least two separate browser
sessions/devices.

Do not label the conference "working" simply because a SignalR
connection succeeds or a participant appears in a list. A successful
test must prove actual two-way audio/video and correct lifecycle
behavior. Document any limitations, such as TURN server availability or
multi-party mesh scaling.

### Meeting modes

-   **Online:** meeting link/room and media controls should be available
    when the occurrence is eligible.
-   **Physical:** show the location and support participant/attendance
    tracking without requiring video.
-   **Hybrid:** support the physical location and online attendance
    together.

Respect the `OnlineMeetingEnabled` field and Meeting Mode configuration.
Do not expose online controls for an occurrence that is not configured
for online participation unless the requirements explicitly permit an
override.

## 8. Invitations, Notifications, and Incident-Related Meetings

Inspect the existing implementation before adding these features.
Intended functionality includes: - Invite selected registered
employees. - Add external email recipients where supported by a clear
schema and validation design. - Send invitations with meeting title,
date/time, time zone, location or online join link, and relevant
instructions. - Track invitation status. - Send reminders before
meetings where configured. - Handle invitation cancellation or meeting
rescheduling. - If incident-related meeting creation is supported, allow
selection of an incident and invite relevant people associated with it
according to business rules. - Avoid sending duplicate invitations when
a meeting or recurrence is updated. - Keep email delivery configuration
in secure configuration/environment settings, not hardcoded in source
control.

Do not invent incident APIs, employee relationships, SMTP settings, or
external-participant database fields. Verify them first.

## 9. Security and Authorization

Inspect existing authentication and authorization before changing them.
The intended system needs secure, role-appropriate access.

Confirm: - Whether JWT authentication or another authentication
mechanism is already configured. - How the current user and employee ID
are resolved. - Which roles can create/edit series and schedules. - Who
can manage participants and invitations. - Who can start/end an
occurrence. - Who can edit or approve minutes. - Who can assign or close
action items. - How external participants, if implemented, are
restricted to their meeting.

Enforce authorization on the backend, not only by hiding Angular
buttons. Validate request bodies, IDs, foreign keys, status transitions,
and user permissions. Do not trust a client-supplied `CreatedBy`,
`EmployeeId`, or role without verifying it according to the current
authentication model.

## 10. Dashboard and Reporting

The existing dashboard has fetched occurrence data and categorized
meetings by status. Verify its current behavior and API contracts. The
planned dashboard/reporting capabilities include: - Upcoming and
scheduled meetings. - Active meetings. - Completed and cancelled
meetings. - Meeting details and participant counts. - Attendance and
participation history. - Minutes and action-item summaries. - Pending
approvals and overdue actions. - Filters by date, department, meeting
type, mode, and status where supported.

Use actual backend data. Do not hardcode dashboard metrics or infer
status from display text when stable IDs or API fields are available.

## 11. Development Rules

Follow these rules throughout implementation:

1.  **Inspect before editing.** Review the ZIP's folder structure,
    Angular routes/modules, models, services, controllers, DTOs,
    DbContext, migrations, appsettings, launch settings, and SignalR
    hub.
2.  **Preserve working functionality.** Avoid broad refactors or
    rewriting working modules to solve a local problem.
3.  **Respect the database.** Confirm actual PostgreSQL columns, data
    types, constraints, and relationships before editing entities or
    migrations.
4.  **Keep contracts aligned.** Angular models and service payloads must
    match the API DTOs and response envelope exactly.
5.  **Avoid invented codebase details.** Never assume filenames,
    methods, routes, properties, package versions, or APIs without
    checking.
6.  **Use small, testable steps.** Explain the files to change, provide
    complete code for the relevant files when requested, and give the
    exact commands and test steps.
7.  **Do not hide failures.** Surface compiler errors, API validation
    failures, FK violations, and Npgsql errors clearly.
8.  **Do not claim success without evidence.** Distinguish implemented,
    tested, partially tested, and planned functionality.
9.  **Avoid unnecessary dependencies.** Reuse installed packages and
    existing conventions where possible.
10. **Protect secrets.** Never place real passwords, tokens, or SMTP
    credentials in source code.
11. **Keep time handling consistent.** Be deliberate about time zones,
    `DateOnly`, `TimeOnly`, `DateTime`, and PostgreSQL timestamp types.
12. **Make business rules explicit.** Document status transitions,
    recurrence rules, invitation behavior, and permissions.
13. **Keep the UI usable.** Prefer dropdowns, lookup data, contextual
    participant management, and clear feedback over raw database IDs.
14. **Test end to end.** Verify the browser UI, API response, database
    persistence, and real-time behavior where relevant.

## 12. Reported Current Status --- Verify Against the ZIP

The following is the status reported in previous conversations, not a
guarantee that every item is present in the uploaded ZIP.

  ------------------------------------------------------------------------------
  Area                           Previously reported     Required next action
                                 status                  
  ------------------------------ ----------------------- -----------------------
  Angular and API project        Existing project is     Inspect ZIP and confirm
                                 running                 structure, versions,
                                                         configuration, and
                                                         entry points

  PostgreSQL / EF Core           Connected and used by   Verify current schema,
                                 APIs                    migrations, and entity
                                                         mappings

  Meeting Series                 Create and list         Verify
                                 confirmed; active-flag  update/deactivate and
                                 fix confirmed           validations

  Meeting Schedule API           Get all, get by ID,     Verify current API;
                                 create, update, soft    complete and test
                                 deactivate reported in  Angular UI with a
                                 backend                 series dropdown

  Meeting Recurrence             Backend implementation  Verify implementation
                                 reported                and frontend; test
                                                         occurrence generation

  Meeting Occurrence             API returns occurrence  Verify CRUD/lifecycle,
                                 data; dashboard         statuses, timestamps,
                                 consumes it             cancellation, and time
                                                         handling

  Meeting Participant API/UI     CRUD and duplicate      Verify against actual
                                 validation reported     DB schema; improve
                                 working                 lookup dropdowns and
                                                         occurrence-based
                                                         workflow

  Master data                    Meeting Mode and        Verify endpoints and
                                 Meeting Type APIs/data  lookup coverage
                                 were tested previously  

  Dashboard                      API data loads; signals Verify
                                 resolved a stale        loading/error/empty
                                 loading display         states and status
                                                         calculations

  SignalR                        Connection and basic    Verify current hub and
                                 join/leave/start/end    test multiple clients
                                 behavior were           
                                 previously tested       

  Actual WebRTC audio/video      Not confirmed as        Implement/verify real
                                 complete                two-way media with
                                                         multiple clients

  Invitations and email          Requirements discussed; Inspect and implement
                                 implementation          only after confirming
                                 unconfirmed             schema/configuration

  Incident-based invitations     Requirement discussed;  Verify incident API and
                                 implementation          employee/incident
                                 unconfirmed             relationships

  Minutes and action items       Database design         Inspect actual
                                 discussed;              implementation and
                                 frontend/backend        build missing workflow
                                 completion unconfirmed  

  Authentication/authorization   Must be inspected       Verify login,
                                                         tokens/session, roles,
                                                         and backend policy
                                                         enforcement

  Reports and reminders          Planned/uncertain       Verify current
                                                         implementation;
                                                         prioritize after core
                                                         meeting lifecycle
  ------------------------------------------------------------------------------

## 13. Recommended Implementation Order

After inspecting the ZIP, report the real status and adjust the order to
fit existing code. A reasonable default sequence is:

1.  **Repository and API audit:** list projects, Angular modules/routes,
    backend controllers/services, DTOs/entities, database mappings,
    migrations, SignalR hub, and implemented tests.
2.  **Core master data and Meeting Series:** verify
    create/list/edit/deactivate and validation.
3.  **Meeting Schedule UI:** series dropdown,
    date/time/time-zone/location, online-enabled flag,
    list/edit/deactivate, and API validation.
4.  **Recurrence and Occurrences:** confirm recurrence rules,
    generation, duplicate prevention, cancellation, and lifecycle
    transitions.
5.  **Participants:** occurrence-based participant management,
    employee/role/status lookups, duplicate checks, and invitation
    state.
6.  **Authentication and authorization:** enforce access rules before
    enabling host controls in production.
7.  **Conference lifecycle:** start/join/leave/end APIs and persistent
    occurrence status/timestamps.
8.  **Real-time conference:** SignalR events plus working WebRTC media;
    test in multiple browsers/devices.
9.  **Attendance and meeting records:** join/leave tracking, minutes,
    decisions, approval, and action items.
10. **Invitations and notifications:** email invitations, reminders,
    rescheduling/cancellation notices, and incident-related invitations
    if supported.
11. **Dashboard and reports:** real API-backed metrics, filters,
    attendance, pending approvals, and overdue actions.
12. **End-to-end testing and deployment readiness:** configuration,
    HTTPS, production media connectivity, error handling, and
    documentation.

Do not follow this order mechanically if inspection reveals a dependency
or an already completed feature. Reuse what exists and prioritize the
next verified gap.

## 14. Definition of Done

A feature is complete only when: - It matches the existing business
rules and database schema. - The Angular UI and API contracts agree. -
The API validates inputs and handles errors correctly. - Data persists
correctly in PostgreSQL. - Relevant foreign keys and constraints are
respected. - The UI shows correct loading, success, empty, and error
states. - Authorization is enforced where required. - Create/edit/delete
or lifecycle operations have been tested as applicable. - Relevant
date/time and time-zone behavior has been verified. - Regression tests
or practical manual test steps pass. - The implementation status is
accurately reported.

For conference functionality specifically, "done" requires verified
media exchange (audio and video) between at least two separate clients,
working mute/camera controls, correct join/leave updates, and persistent
start/end status and timestamps. A successful SignalR handshake alone is
not sufficient.

## 15. First Response Required from the Next AI

Before changing code, inspect the supplied ZIP and respond with:

1.  The actual frontend and backend project structure.
2.  The detected framework/package versions and application startup
    configuration.
3.  The actual API controllers, services, DTOs, entities, DbContext,
    migrations, and SignalR hub relevant to meetings.
4.  The current PostgreSQL schema and any mismatches between database
    columns and entity models that can be confirmed from available
    files.
5.  A status matrix separating **verified working**, **implemented but
    unverified**, **partially implemented**, **missing**, and
    **blocked/unclear**.
6.  The most important next step, with the exact files to change and
    why.

Then implement one coherent feature at a time. Explain how to run and
test each change before moving on. Keep the existing project intact and
prioritize a properly functioning end-to-end Corporate Safety
Conference/Meeting workflow.
