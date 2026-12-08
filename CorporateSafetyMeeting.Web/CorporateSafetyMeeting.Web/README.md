# Corporate Safety Meeting Web

**Local network access (27 November 2026):** HTTPS hosting is configured at **https://192.168.1.85:8443/CorporateSafetyMeeting.Web/**. See [LAN setup and client certificate instructions](deployment/lan/README.md). The host must remain running; another computer needs the supplied public certificate and access to the same private network. Host-side checks passed; a physical two-computer call still needs testing.

**Latest development (26 November 2026):** Administrators can review and remove older Chat content through **Facilities → Retention**. Policies are off by default; saving one never deletes messages. Every cleanup requires a dated preview and explicit confirmation. Private groups are also available through **Chat → Private groups → New group**. See [current progress and verification](docs/Development_Progress.md).

**Interface refresh (25 November 2026).** SafetyMeet now uses a simpler light workspace with grouped navigation, larger text and consistent buttons, fields and tables. The demo users and meetings remain available.

- **Overview** replaces the Dashboard label. In-progress meetings appear first, with direct room access. Summary buttons filter the list; title/code/location search and Clear filters help find a meeting quickly.
- **Meeting details** puts the next action at the top, followed by compact agenda, participant, invitation, attendance, minutes and action shortcuts. Schedule metadata and activity history expand when needed. Lifecycle actions still require the existing confirmation and server permissions.
- **Meeting planning** has linked steps for series, dates/location and generation. Series form controls now have associated labels. **Inbox** highlights the unread count, and sign-in offers an optional Show/Hide password button.
- **Meeting room** explains Join room, then device selection. Cameras/microphones stay off until chosen. Call controls sit above the videos and remain accessible while scrolling; Leave room is available beside them. The phone lobby keeps Join visible without scrolling.
- Mobile navigation supports keyboard focus containment, Escape, focus restoration and an inert background. Ordinary employees see Overview, Inbox and Chat; accounts requiring a password change have no workspace shortcuts.

Preview: [overview](docs/ui-refresh/overview-desktop.png), [phone layout](docs/ui-refresh/overview-mobile.png), [meeting details](docs/ui-refresh/meeting-details-desktop.png), [sign-in](docs/ui-refresh/login-desktop.png), [phone lobby](docs/ui-refresh/room-lobby-mobile.png), [video room with synthetic test media](docs/ui-refresh/video-call.png).

Validation: 231 Angular tests pass; administrator and employee browser checks pass across 17 checks, including desktop/390px layouts and mobile keyboard navigation. The three-browser WebRTC integration test passes audio/video exchange, controls, leave/rejoin, reconnecting, meeting end and media cleanup in a disposable database. The production build is 479.58 kB initially, below the unchanged 500 kB budget, with meeting details loaded on demand. No API or database migration is required.

The illustrated manual below describes the same workflows; its 24 November screenshots predate this visual refresh. Use Overview wherever the manual says Dashboard.


**Start here — illustrated project help manual (updated 26 November 2026):**
[PDF](docs/Project_Help_Manual.pdf) · [editable Word](docs/Project_Help_Manual.docx) ·
[offline HTML with search and enlarged screenshots](docs/Project_Help_Manual.html) ·
[source](docs/Project_Help_Manual.md).
The 72-page manual explains roles, account access, planning, generation, participants, agendas,
meeting lifecycle, WebRTC, attendance, minutes, action items, invitations, the Inbox and remaining development phases.
It includes 58 application screenshots and five workflow/architecture diagrams, using fictional
training records in a disposable database. Begin with chapters 01–03, then follow the worked example.

**Latest local feature: attendance reports and CSV exports (24 November 2026).**
Open **Meeting details → Review attendance → Attendance report & CSV**. The report compares original
attendance with reviewed outcomes and downloads three separate CSV files: people, original records
and room visits. It uses the existing attendance-review snapshot and permissions; no migration or
new dependency is needed. Chapter 43 explains the screen and exported columns.

- Original-status totals count records, including duplicates. Reviewed-status totals count people
  with an Approved outcome whose source evidence is unchanged. Not recorded never implies Absent.
  Withdrawn/changed-evidence reviews retain their previous values but are excluded from reviewed totals.
- People CSV has one row per person, with separate original and reviewed columns. Duplicate original
  durations are left blank rather than added. Records CSV preserves every original record. Visits CSV
  preserves every saved room interval, including last-verified time and open/closed state.
- The owner/admin and assigned Host/Co Host have meeting scope. Ordinary participants have personal
  scope, including for downloads. Removed/inactive historical records remain visible to authorized
  reviewers. Every export rechecks scope and rereads the database; preview search/filters do not narrow it.
- Each request uses one consistent read snapshot. CSV rows identify the meeting, status, scope and UTC
  snapshot time. Non-Completed/Closed meetings and open room visits are marked provisional. Room
  duration combines verified visits; manual clocks/durations remain as stored. Empty files contain
  headings only; blank durations mean unknown/not applicable, while zero remains an explicit value.
- UTF-8 BOM, quoted cells, escaped quotes and CRLF record separators preserve names and multiline text.
  Formula-like text, including whitespace/control-prefixed and full-width initiators, gets a protective
  apostrophe. Numeric values retain their unprefixed digits. This export is intended for human spreadsheet review;
  spreadsheet edits/re-saving can change protections, so downstream imports need their own validation.
  See [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180) for CSV structure and
  [OWASP CSV Injection](https://community.owasp.org/attacks/CSV_Injection) for spreadsheet handling limits.
- Downloads use authenticated HTTP, attachment filenames containing only generated identifiers,
  no-store responses and no-sniff headers. They omit private legacy notes, account/room identifiers,
  review write tokens and internal evidence snapshots. No attendance or audit rows are written by reports.

API: GET `/api/AttendanceReports/{id}` for the scoped report. GET the same URL followed by
`/people.csv`, `/records.csv` or `/visits.csv` for a fresh export. Unknown formats are rejected.
Use `npm.cmd run test:attendance-report` for real Chrome downloads. The preview clears on access
failure, cancels old downloads on navigation, and supports a scrolling report table on mobile.

Validation: **227 Angular tests and 277 API/PostgreSQL/SignalR tests pass**, with one conditional setup
test skipped. The production build passes at 490.76 kB initially, within the 500 kB budget; the report
module loads on demand. Tests cover raw/reviewed totals, repeated visits, duplicate/unknown durations,
withdrawn/stale reviews, fresh permissions, empty files, Unicode, multiline cells and formula-like text.
The separate-browser workflow passes real CSV downloads and role changes; evidence and fictional CSVs
are recorded in `.angular/cache/attendance-report-browser-evidence.json`. The full manual walkthrough,
including its three-browser WebRTC call, passes. PDF/HTML exports validate at 45 pages with 38 illustrations;
the editable Word file passes XML/ZIP checks. The updated API and Angular app are running locally.

Next local task: minutes and action-item reports/exports. Cross-meeting analytics, email delivery,
multi-step approvals, external guests and public WebRTC deployment remain pending.

**Completed feature: reviewed attendance outcomes (24 November 2026).**
After **End meeting**, open **Meeting details → Review attendance**. The owner or administrator can
choose **Review attendance**, classify the outcome as Present/Late/Absent/Excused, enter a reason,
confirm the review and save. Chapter 42 of the manual explains this with a real application screenshot.

- Reviews are allowed only for a valid Completed meeting with no open room visits. Hosts/Co Hosts
  retain whole-meeting read access; ordinary attendees see only their own outcome and review history.
  Closed meetings are read-only. Current assignments, recorded historical attendees and people with
  retained outcomes are eligible; reviewing never grants membership or revives a disabled account.
- Present/Late may have confirmed whole minutes from zero to the actual meeting length, or no duration
  if unknown. Absent/Excused have no duration. Required reasons allow 500 characters and are visible
  to the subject and authorized reviewers. Saving approves in one step; multi-step approval is pending.
- Reviewed outcomes supplement original records. No room visit, raw status, join/leave timestamp,
  private legacy note or raw duration is overwritten. Reviews can cover assigned people with no raw
  attendance, including physical attendees. Duplicate original records remain flagged and visible.
- **Review again** creates a revision. **Withdraw outcome** requires a reason and confirmation;
  it retains history and removes approval. **Review history** pages through every revision, 20 at a time.
  The four existing totals and legacy administrator summary still describe raw attendance; the separate
  reviewed count excludes withdrawn outcomes and approvals whose original evidence has changed.
- Save/withdraw use the displayed version and evidence token. Concurrent creation/editing, changed
  evidence and lifecycle changes require Refresh. An approval is flagged if the source later changes.
  Evidence snapshots, authenticated actors, UTC timestamps and audit events commit atomically.
  Source snapshots omit private legacy notes and connection/session identifiers.

Apply the additive API migration `Database/006-attendance-corrections.sql` before starting this version.
It adds `MeetingAttendanceCorrection`; `npm.cmd run db:update` includes all six migrations.
API: PUT `/api/AttendanceCorrections/{occurrenceId}/{employeeId}` saves an outcome; POST the same URL
plus `/withdraw` withdraws it; GET `/history?beforeId=...` reads revisions. Writes accept
`{version, sourceToken, reason, confirmed, attendanceStatusId, durationMinutes}`; a new review has a
null version. The existing attendance-review GET supplies permissions, statuses, outcomes and tokens.
Tokens are supplied only to authorized editors. Cookie/CSRF and owner checks protect every write.
Employee → series → occurrence locks serialize writes; evidence and versions are checked inside them.

Verification commands: `npm.cmd test -- --watch=false`, `npm.cmd run test:api`,
`npm.cmd run test:attendance-corrections`, `npm.cmd run build` and `npm.cmd run docs:manual:capture`.
Browser checks cover independent organizer/host/attendee sessions, retained visits, withdrawals,
history, stale evidence, mobile layout and permission removal, using only disposable records.

Validation: **217 Angular tests and 270 API/PostgreSQL/SignalR tests pass**, with one conditional
setup test skipped. The separate-browser correction workflow passes; evidence is saved in
`.angular/cache/attendance-corrections-verification.json`. The production build passes at 490.57 kB
initially, within the 500 kB budget. Attendance loads on demand. Migration 006 was applied locally;
the existing 14 employees, 4 accounts, 40 meetings, 3 attendance records and 5 visits were unchanged.
No reviewed outcomes or test data were added to the application database.
The full manual walkthrough passes, including its three-browser WebRTC call. The PDF/HTML/Word
exports validate at 44 pages with 37 illustrations; chapter 42 covers reviewed attendance.

Attendance reporting and CSV exports are now implemented above.
Email delivery, multi-step approvals, external guests and public WebRTC deployment remain pending.

**Completed feature: agenda discussion progress (6 November 2026).**
After Start, open **Meeting details → View agenda**, or use **Agenda (new tab)** from the room to
keep the call open. The existing database already had Pending, In Progress, Completed, Skipped and
Deferred statuses; previously only pre-meeting planning was implemented. These statuses now drive a
validated discussion workflow using the existing MeetingAgenda and MeetingAuditLog tables.

- The series owner, administrator and assigned Host/Co Host can record progress during a valid Active
  meeting. Ordinary attendees read progress/history. Presenter selection alone grants no permission;
  Host/Co Host access still does not permit editing the plan's title, order, presenter or shared notes.
- Pending → In Progress → Completed is the normal path. Only one topic can be In Progress at a time.
  Pending/In Progress topics can be Skipped or Deferred with a reason. Completed/Skipped/Deferred can
  be reopened to Pending with a reason, then started separately. Other transitions are rejected.
- All changes require confirmation and the current item version. Notes allow up to 500 characters;
  skip/defer/reopen require a nonempty reason. They are shared with attendees. A conflict keeps the
  unsaved note for copying and blocks more changes until the confirmation is closed and data refreshed.
- The completion meter counts active Completed topics only. Ending the meeting freezes progress and
  preserves unfinished statuses; it never silently completes topics. Discussion changes do not create
  minutes, action items, attendance records or notifications. Enter formal outcomes in their own screens.
- Discussion history shows the prior/new status, authenticated actor, UTC clock and note, with 20-event
  pagination. It excludes planning audit events. Removed topics/history remain manager-only; revoked
  assignments lose access. Legacy states remain readable without invented audit events or transitions.

API: POST `/api/MeetingAgenda/{id}/progress` accepts `{version, action, note}`; actions are `start`,
`complete`, `skip`, `defer`, `reopen`. GET `/api/MeetingAgenda/{id}/progress-history?beforeId=...`
returns retained progress events. The occurrence GET adds `canProgress`, `progressMessage` and an
item-ID `progressActions` map. Client-supplied actor/status IDs cannot override the transition.
Employee → series → occurrence → topic locks serialize concurrent starts, membership/planning changes
and End; status, modification metadata and audit commit together. Exactly one active master for each
supported status is required. No schema migration or new dependency is needed.

Validation: **209 Angular tests and 260 API/PostgreSQL/SignalR tests pass**, with one conditional setup
test skipped. The new checks cover Host/Co Host versus participant permissions, concurrent topic starts,
End races, stale versions, invalid states, shared history pagination and audit-failure rollback.
Use `npm.cmd run test:agenda-progress` for the Chrome workflow; manual chapter 41 explains the controls.
The separate-browser workflow passes shared progress/history, required reasons, conflict recovery,
mobile layout and unfinished-topic preservation after End. Evidence is in
`.angular/cache/agenda-progress-browser-evidence.json`. The production build passes at 490.57 kB
initially, within the existing 500 kB budget; the expanded agenda module loads on demand.

Reviewed attendance outcomes are now implemented above. Email delivery, advanced approvals,
wider reports/exports, external guests and public WebRTC deployment remain pending.

**Completed feature: automatic meeting reminders (6 November 2026).**
Open **Meeting details → Manage invitations → Automatic reminder** after publishing an invitation.
Choose minutes before the confirmed meeting time, review the displayed UTC due time, check the
automatic-delivery box and save. Publication alone does not enable reminders.

- One optional reminder is retained per invitation revision. The offset is 1–10,080 minutes and its
  due time must be in the future. Pending schedules can be updated/cancelled; cancelled schedules can
  be enabled again for the current revision. Delivered/skipped reminders cannot run again. Conflicts
  require Refresh; server versions protect against another manager or the worker finishing first.
- A background API worker scans at startup and about every 30 seconds. Keep the API and PostgreSQL
  running; the browser may be closed. Schedules persist across restarts. After downtime, a due job
  catches up only before the meeting's scheduled start, while it remains unstarted and Scheduled.
- Delivery revalidates the invitation revision/content, active series, lifecycle and the scheduling
  manager's enabled account, active employee and current ownership/planning role. Changed, replaced,
  cancelled, started, expired or unauthorized schedules are marked Skipped with a reason when due.
  No job is automatically transferred to a revised invitation: publish and schedule it explicitly.
- Recipients must still have active assignments, participant roles, employees and enabled accounts.
  Declined responses are excluded. A reminder preserves RSVP and invitation read receipts. Manual
  reminders use separate duplicate keys, so manual plus automatic delivery can produce two messages.
- The newest 20 schedules and results appear in the manager screen; older database/audit records are
  retained. Delivery means a durable app Inbox message, not email, an opened message or a push alert.
  Attendees use Refresh inbox to see it.

Apply `Database/005-automatic-reminders.sql` before starting this API version. It adds
`MeetingAutomaticReminder` with a unique invitation reference and a partial due-job index, preserving
existing records. `npm.cmd run db:update` now applies all six migrations. No new dependency is needed.

API contracts: POST `/api/invitations/occurrence/{id}/automatic-reminders` accepts
`{invitationId, minutesBefore, version}`; omit/null the version only for a revision with no schedule.
POST `/api/invitations/occurrence/{id}/automatic-reminders/{reminderId}/cancel` accepts `{version}`.
The existing invitation-manager GET includes `automaticReminders`; recipient Inbox APIs are unchanged.
Both endpoints enforce manager scope, cookie authentication and CSRF. Changes and delivery outcomes
retain before/after audit events and the scheduling actor. Employee → series → occurrence locks and
unique notification keys prevent duplicate delivery across API instances. Message insertion, job
completion and audit commit together; transient failures roll back and are retried on later passes.

Operations: `Reminders:PollSeconds` (environment `Reminders__PollSeconds`) defaults to 30, clamped to
1–300. Each pass handles up to 25 due jobs ordered by due time/ID; a backlog can add delay. Failed scans
or jobs are logged and retried without stopping the worker. Apply migrations explicitly; startup does
not modify schema. Tests use a one-second interval and disposable databases, never real recipients.
Use `npm.cmd run test:reminders` for the separate-browser workflow. Manual chapter 40 explains usage.

Validation: **202 Angular tests and 250 API/PostgreSQL/SignalR tests pass**, with one conditional setup
test skipped. Reminder checks cover restart catch-up, expiry, authorization/recipient changes, two
concurrent API workers, rollback/retry and version races. The Chrome workflow passes scheduling,
updating, cancellation, conflicts, private Inbox delivery and mobile layout. Production builds pass
at 490.46 kB initially (500 kB budget); reminders remain in the lazy invitation module. Browser evidence:
`.angular/cache/automatic-reminders-browser-evidence.json`. PDF/HTML/Word manual exports validate at
42 pages with 35 illustrations, including the new automatic-reminder screenshot.

Agenda discussion progress is now implemented above. Email delivery, advanced approvals,
wider reports/exports, external guests and public WebRTC deployment remain pending.

**Completed feature: invitations, Inbox and manual reminders (6 November 2026).**
Open **Meeting details → Manage invitations**, confirm the meeting time zone, choose recipients,
preview the details, check the review box and publish. Attendees open **Inbox** to read and respond.
This is delivery inside the app; email and push alerts remain pending. Automatic reminders are now available above.

- The series owner and administrators can publish for future, unstarted Scheduled meetings in an
  active series. Recipients must be assigned active employees with active participant roles and enabled
  accounts. Missing accounts are identified in the picker; email addresses are not required.
- The time zone must be explicitly confirmed: the initial browser-zone suggestion is not the meeting's
  authoritative zone. Publication stores an immutable local/UTC time snapshot, content and revision.
  Invalid/ambiguous daylight-saving times are rejected. A stale preview must be reviewed again.
- An unchanged publication delivers only to recipients missing that revision, preserving responses.
  Changed content creates a revision; select everyone who needs it. Prior messages remain historical.
- Inbox messages are private to the recipient, including against other organizers/admins. Opening
  records a read receipt separately from Accepted, Declined or Tentative. Responses require the current
  invitation before Start or its scheduled time; actor/time audit and version checks protect changes.
  Published responses cannot be overwritten through participant editing. Declining retains assignment.
- Manual reminders cover eligible recipients of the current invitation except Declined, at most once
  per recipient/revision/UTC day. They do not reset responses. Changed occurrence details, rescheduling
  and cancellation add notices atomically for eligible previously invited people. Saving identical
  details does not add a notice. Rescheduling requires publishing a revised invitation for new responses.
- The Inbox loads 20 messages per page. Its unopened count covers loaded messages; use Refresh for
  new messages. Removing an assignment hides its messages while retaining database history.

Schema: apply the additive API script `Database/004-meeting-invitations.sql` before using this build.
It creates MeetingInvitation, MeetingInvitationRecipient and MeetingNotification with foreign keys,
unique delivery keys and indexes. `npm.cmd run db:update` applies all five repeatable migrations.
Existing employee, account, meeting and attendance data is retained. No new package is required.

API: `GET /api/invitations/occurrence/{id}`; POST its `/preview`, `/publish` and `/remind`
routes; `GET /api/inbox?beforeId=...`, `GET /api/inbox/{id}`, POST `/{id}/read` and
`/{id}/respond` (relative to /api/inbox). Publish requires the preview token; respond requires the
returned response version. Cookie/CSRF protection, workspace roles, ownership and no-store caching
apply. Publication locks employee/series/occurrence writes; lifecycle and RSVP share occurrence locks.

Validation: **196 Angular tests and 240 API/PostgreSQL/SignalR tests pass**, with one conditional setup
test skipped. `npm.cmd run test:invitations` passes separate-browser publication, responses,
reminders, changed/cancelled meetings and mobile layouts using disposable data. Evidence:
`.angular/cache/invitations-browser-evidence.json`. The production build passes at 490.46 kB initially,
within the 500 kB budget; invitations load on demand. The manual now includes chapters 38–39.

Automatic reminders and agenda discussion progress are now available above. Email delivery,
advanced approvals and wider reports remain pending. Public WebRTC deployment
still needs a server/domain and a verified TURN relay.

**Completed feature: action items (6 November 2026).** Open **Meeting details → View action items**.
The existing model/table, priority/status masters and service registration were present; the service
had unvalidated CRUD and no controller or UI. They now support a complete occurrence-scoped workflow:

- The series-owning Organizer and administrators assign work with an active participant owner, due
  date and priority, optionally linked to an active topic in the same meeting. Add a participant first
  if the intended owner is absent from the picker. Login access is separate from assignment.
- Assigned attendees read all current actions. Assignees and managers can start or complete work;
  an Employee Host cannot manage other people's actions merely because of the Host role.
- Open → In Progress → Completed, or Open → Completed, are supported. Completion requires a note
  and records the authenticated actor/time. Managers can cancel unfinished work or reopen completed/
  cancelled work with a reason. Reopening returns to Open and clears the current closure fields.
- Completed/cancelled items are locked until reopening. Cancellation preserves the record; no delete
  endpoint is provided. Manager-only history retains before/after text, owners, dates, priorities,
  status, closure, actor and notes, loading 20 events per page.
- Overdue is computed from unfinished work with a target date before the current UTC date. It does
  not replace the stored Open/In Progress status. Past due dates are allowed. Search, status,
  assigned-to-me and overdue filters are available; the counts always cover the whole meeting.

Changes require a valid Active or Completed meeting; an inactive series still permits follow-up on
its completed occurrence. Closed/cancelled/unstarted/inconsistent occurrences are read-only. Removed
or archived owners remain visible historically; managers must reassign before work can progress.
Legacy null fields remain readable; unsupported/inactive action statuses are read-only. Historical
audit events are not invented for older records. No schema migration or new package was required.

API contracts: `GET /api/MeetingActionItem/occurrence/{id}`, `GET /api/MeetingActionItem/{id}`,
`POST /api/MeetingActionItem`, `PUT /api/MeetingActionItem/{id}`, and
`POST /api/MeetingActionItem/{id}/transition` with `{version, action, note}`. Actions are `start`,
`complete`, `cancel`, `reopen`; PUT also requires the returned xmin `version`. The occurrence is
immutable, client status selection is rejected and the actor is derived from the authenticated user.
`GET /api/MeetingActionItem/{id}/history?beforeId=...` returns retained manager-only history.
Reads enforce occurrence membership/ownership and no-store caching. Writes lock the shared employee
transaction lock, occurrence and action, in that order; concurrent changes return 409 and retain UI
entries for copying. Existing nullable/timestamp mappings now match PostgreSQL; new event clocks are UTC.
Limits: 5,000 description characters, 500 note/reason characters and 500 retained actions per occurrence.

Validation: **185 Angular tests and 228 API/PostgreSQL/SignalR tests pass**, with one conditional setup
test skipped. `npm.cmd run test:actions` passes the Chrome organizer/assignee/reader workflow, including
stale writes, owner scope, progress after End, cancellation/reopening, history and mobile layout. Test
records use disposable databases. Evidence: `.angular/cache/actions-browser-evidence.json`. The production
build passes at 489.35 kB initially, within the existing 500 kB budget; actions load on demand. Manual
chapter 37 now explains the feature. Refresh the app after restarting the API to load source updates.

The room's **Actions (new tab)** link keeps the call open. Actions are entered separately from minutes;
finalizing minutes does not generate tasks. Assignment/status changes do not send messages. Meeting invitations and manual reminders are now
implemented as described above. Reviewed attendance outcomes are now available; advanced approvals and wider reports remain pending. Public media
deployment remains deferred until a server/domain is available.

**Completed feature: minutes and decisions (6 November 2026).** Open **Meeting details → View minutes**.
The series-owning Organizer and administrators can save private drafts during a valid Active or
Completed meeting. Summary, discussion, decisions and conclusion each allow 20,000 characters; at least
one nonempty section is required to save. A summary and decisions are required to approve and finalize
after End. This is one-step approval: the owner or administrator may approve their own saved draft.
Assigned attendees, including an Employee Host, can read finalized minutes only. Drafts and revision
history remain private to managers. The room's **Minutes (new tab)** link leaves the call open.

Finalization locks editing and records the authenticated approver. Only an administrator can reopen
locked minutes of a valid Completed meeting, with a required reason. Reopening hides the document from
attendees until approval again; the previous approved text remains in history. Closed, cancelled,
unstarted or inconsistent meeting states are read-only. There is no permanent deletion. Every save,
approval and reopening advances the revision and retains before/after text, actor, time and reason.
The history screen loads 20 events at a time and opens a selected revision as read-only. Older records
can predate audit tracking. UTC clocks match the existing timestamp-without-time-zone database columns.

The existing MeetingMinutes model/table is reused; no schema migration or new package is needed.
The API enforces ownership/membership and marks responses no-store. New endpoints are:

- `GET /api/MeetingMinutes/occurrence/{id}`: permissions and the visible current document.
- `POST /api/MeetingMinutes/{id}/finalize`: approve a saved document with `{version}`.
- `POST /api/MeetingMinutes/{id}/reopen`: administrator correction with `{version, reason}`.
- `GET /api/MeetingMinutes/occurrence/{id}/history?beforeId=...`: manager-only revision events.
- `GET /api/MeetingMinutes/history/{auditId}`: manager-only before/after snapshots.

Existing POST creates drafts only; PUT requires the returned xmin `version`. The occurrence is immutable,
identity/approval fields cannot be supplied to bypass the workflow, and DELETE returns a conflict for
retained records. Old API callers must adopt these contracts. Writes lock the occurrence then minutes,
serializing lifecycle changes and concurrent saves; stale writes return 409 and keep UI entries for copying.

Validation: **176 Angular tests and 217 API/PostgreSQL/SignalR tests pass**, with one conditional setup
test skipped. `npm.cmd run test:minutes` passes the separate-browser draft, approval, correction,
history, access, conflict and mobile workflows against a disposable database. Evidence is in
`.angular/cache/minutes-browser-evidence.json`. The production build stays below the existing 500 kB
initial budget (488.57 kB); minutes load on demand. The updated PDF/HTML/Word manual includes chapter 36.
Restart the API and refresh Angular after pulling these source changes.

Action items, agenda discussion progress and reviewed attendance are now implemented above.
Advanced approvals, email delivery and wider reports remain pending. Finalizing minutes does not send
notifications or create tasks automatically.

**Completed feature: agenda planning (6 November 2026).** Open **Meeting details → View agenda**.
Administrators and the series owner can create/edit topics, select presenters, estimate minutes,
add shared notes, reorder, remove with a reason and restore original records. Assigned attendees can
read active topics. Planning is limited to pristine Draft/Scheduled occurrences in an active series;
starting, ending or cancelling makes agenda planning read-only. The room's **Agenda (new tab)** link keeps
the call open. Presenter selection does not grant meeting membership. Pending is resolved from the
existing master data; agenda planning does not advance discussion statuses or create action items.

The existing MeetingAgenda CRUD was retained and hardened. New endpoints include
`GET /api/MeetingAgenda/occurrence/{id}`, `POST /api/MeetingAgenda/occurrence/{id}/reorder`,
and `POST /api/MeetingAgenda/{id}/restore`. GET-all is scoped to managed meetings; item/occurrence
reads enforce membership. Update requires the returned `version`; DELETE now requires JSON
`{version, reason}`; restore requires `{version}`; reorder requires the complete active list of
`{meetingAgendaId, version}` entries. Old callers must adopt these concurrency contracts.
Topics cannot be moved between occurrences, active positions cannot collide, and new presenters must
be active employees. Unchanged historical presenter references remain readable. Restore appends if
its former position is occupied. No schema migration or new package was required.

Writes lock the series then occurrence, matching lifecycle planning and serializing concurrent Start,
deactivation and agenda changes. Reorder is transactional. Authenticated actors and before/after JSON
are recorded in MeetingAuditLog; soft removal preserves references. API dates now match the existing
timestamp-without-time-zone columns and record new event clocks as UTC. Limits are 300 title characters,
10,000 description characters, 500 shared-note/removal-reason characters, 1–1440 estimated minutes,
and 500 active topics. Estimates are advisory; the UI flags overruns and distinguishes missing values.

Validation: 166 Angular tests and 209 API tests pass (one conditional setup test skipped).
`npm.cmd run test:agenda` also passes and covers planning,
permissions, ordering, restore, stale writes, lifecycle races, mobile layout and the separate room link.
Tests use disposable databases. Evidence: `.angular/cache/agenda-browser-evidence.json`. The production
build is 486.60 kB initially; agenda and account administration load on demand. Manual chapter 35 now
walks through the feature. Minutes, decisions, discussion progress and action items are now implemented
as described above.

**Employee Management (6 November 2026).** Sign in as the administrator and
open **Employees → Add employee → Save and create login**. Add the person's name, unique employee
code and email, then choose their username, workspace role and temporary password. After their first
password change, assign them to the desired meeting occurrence. Any normal employee account can use
WebRTC when assigned to an active online-enabled meeting; special RTC accounts are not required.

The directory supports search, profile editing, archive and restore. Archiving disables the linked
account, revokes sessions and disconnects active calls while preserving meeting and attendance history.
Restoring preserves the same employee ID and leaves sign-in disabled until **Manage login → Enabled**.
The original workspace owner is protected from archival. Concurrent edits return a refresh message;
employee codes are unique across active/archived records, ignoring case. No database migration is needed.

Employee APIs are administrator-only: `GET/POST /api/employees`, `GET/PUT /api/employees/{id}`,
and `POST /api/employees/{id}/archive` or `/restore`. Updates/status changes require the returned
`version`; profile writes use parameterized SQL against the existing Employees table. Account and
employee writes share a transaction lock to prevent concurrent archival and provisioning/re-enabling
from leaving an archived employee with an enabled account. There is no hard-delete endpoint.

Validation: **157 Angular tests pass; 200 API/PostgreSQL/SignalR tests pass**, with one conditional
setup test skipped. `npm.cmd run test:employees` verifies the complete Chrome workflow using a
disposable database: employee creation/edit, account provisioning/password onboarding, participant
assignment, camera/microphone connection, archival stopping media, restore/re-enable/rejoin, retained
attendance visits and desktop/mobile layout. Evidence is `.angular/cache/employees-browser-evidence.json`.
The production build remains within the 500 kB initial budget; the directory is a lazy-loaded module.
The updated help manual explains employee management in chapter 08. Agenda planning is described
above; minutes/decisions and action items remain next, with public hosting deferred.

Rebuild the PDF, Word and self-contained HTML from the existing screenshots with
`npm.cmd run docs:manual` (Python and Chrome required; no application/database access).
To refresh screenshots after UI changes, run `npm.cmd run docs:manual:capture` with Angular
running at port 4200 and the API test-harness prerequisites available, then rebuild the manual.
Capture uses a separate API process and disposable database and verifies a three-person media
call, repeat attendance visits and role-specific review. It does not insert demonstration data
into the normal application database. Asset provenance is in `docs/manual-assets/manifest.json`.

**WebRTC learning guide:** [simple walkthrough](docs/WebRTC_Explained_Simply.md) ·
[Word document](docs/WebRTC_Explained_Simply.docx) · [PDF](docs/WebRTC_Explained_Simply.pdf).

Existing Angular frontend for the Corporate Safety Conference/Meeting Management System.
Initial audit: **23 October 2026**. Progress updated: **4 November 2026**.
Evidence: ../../Corporate_Safety_Conference_Project_Master_Prompt.md,
actual frontend/API source, live Swagger/API, live PostgreSQL schema, and ../../CSMDB.backup.

## Database: build, update and check

The database is built and updated from `CorporateSafetyMeeting.API/Database`:

- `000-baseline.sql` – the original schema (24 tables). Used only for a brand-new, empty database.
- `000-reference-data.sql` – starter lookup values (statuses, modes, roles, priorities, frequencies, standard meeting types).
- `001-…` to the newest number – the updates, applied in order. Each one is written to be safe to run again.

Every update applied is recorded in the table `"SchemaMigration"` (name, checksum, when, by whom). The API refuses to
start when the database lacks an update its build needs and says which; run `npm.cmd run db:update`, then start it again.
(Emergencies only: `Database__SkipSchemaCheck=true` skips the check.)

| Task | Command (from this folder) |
|---|---|
| Update the configured database | `npm.cmd run db:update` |
| See what is recorded or missing | `npm.cmd run db:status` |
| Build a new database from scratch | point the admin connection at the new name, then `npm.cmd run db:create` (creates it if missing), then `node scripts/setup-db-role.mjs` |
| Another database on the same server | add `-- --database <name>` to any of the above |

Adding a schema change: create the next numbered file (for example `021-something.sql`) with its own `BEGIN`/`COMMIT`,
written so it can run twice. The API build embeds it automatically, `db:update` applies it, and the contract tests build
their database from these files, so the tests fail if an update is missing or broken. Never edit `000-baseline.sql`.

## Run and verify

From this frontend directory, with dependencies installed:

~~~powershell
npm.cmd run db:update # Apply the database updates this version needs (required before starting a new API version)
npm.cmd run db:status # List which database updates are recorded, missing or changed
npm.cmd start
npm.cmd run build
npm.cmd test -- --watch=false
npm.cmd run test:api
npm.cmd run test:browser
npm.cmd run test:webrtc
npm.cmd run test:proxy
npm.cmd run test:webrtc:proxy
npm.cmd run test:auth-setup
~~~

App: <http://localhost:4200/CorporateSafetyMeeting.Web/>.
Schedules: <http://localhost:4200/CorporateSafetyMeeting.Web/schedules>.
Recurrence: <http://localhost:4200/CorporateSafetyMeeting.Web/recurrence>.
Participants: <http://localhost:4200/CorporateSafetyMeeting.Web/participants>.
Meeting-specific participant links use /participants?occurrenceId={id}.
The base path is configured in angular.json; production hosting must serve assets at that path and
return index.html for application routes.

Start the API in a separate terminal when it is not already running:

~~~powershell
dotnet run --project "../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API/CorporateSafetyMeeting.API.csproj" --launch-profile https
~~~

Swagger: <https://localhost:7003/swagger/index.html>.
The HTTPS launch profile also specifies http://localhost:5139.
PostgreSQL must be running, and the browser must trust the ASP.NET development certificate.
Connection settings remain in the API configuration; no credentials are reproduced here.

**Room connection fix (6 November 2026):** the development proxy now matches both
`/callHub/negotiate` and transport requests such as `/callHub?id=...`. The old glob
missed the latter URL, leaving normal browser calls stuck on **Joining...**. Restart
`ng serve` after changing `proxy.conf.json`. Room joins now time out after 20 seconds
with a retry message, and **Cancel connection** is available while connecting.
`test:webrtc:proxy` starts its own Angular server and disposable API/database, keeps
the application's proxy rules, and checks a three-browser call using native
WebSockets without browser request interception. It checks bidirectional audio/video,
media controls, leave/rejoin and completion/attendance, then stops its temporary server.
The original `test:webrtc` check continues to cover the intercepted long-polling path.

Application npm/NuGet dependencies are unchanged. Optional local TURN verification uses a pinned Go
toolchain and Pion module under tools/turn-test; downloads stay in the ignored project cache.
The supplied folder has no Git repository, so no commit or historical revision comparison was available.

## Identified architecture

| Area | Actual implementation |
| --- | --- |
| Frontend root | CorporateSafetyMeeting.Web/CorporateSafetyMeeting.Web |
| Bootstrap | src/main.ts -> AppModule; NgModule components with standalone: false |
| Routes | Sign-in/setup, personal account, administrator employee accounts, dashboard, meeting details, meeting series, participants, schedules, recurrence |
| Frontend layers | src/app/core/models, core/services, features; environment-based API URLs |
| Installed frontend versions | Angular core 21.2.20; CLI 21.2.21; TypeScript 5.9.3; RxJS 7.8.2; SignalR client 10.0.11; Vitest 4.1.11 |
| Local tools | Node 24.16.0; npm 11.13.0; .NET SDK 9.0.203 |
| API root | ../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API |
| API versions | Target net8.0; EF Core/Npgsql EF provider 8.0.11; Swashbuckle 6.6.2; explicit SignalR package 1.2.11 |
| Backend layers | Controllers -> service interfaces/implementations -> Data/ApplicationDbContext.cs -> PostgreSQL; manual DTO mapping |
| Startup | Program.cs registers services, PostgreSQL, controllers, development Swagger, CORS for localhost:4200, and /callHub |
| Database | CorporateSafetyMeetingDB; live PostgreSQL 18.3; 24 original tables plus AppAccount/AppSession added on 1 November. Supplied custom-format backup reports PostgreSQL 18.6 |

Installed versions were read from local packages; package.json contains version ranges.
Both frontend environment files use /api on the app origin. Angular proxies /api and /callHub to
https://localhost:7003 through proxy.conf.json. The production environment is marked production: true.
Production hosting must reverse-proxy those paths over HTTPS; deployment remains outstanding.

### API inventory

Thirteen controllers exist, including authentication and account administration:

- AuthController: session/CSRF initialization, one-time setup, login, logout and password change.
- AccountsController: administrator-only list/provision, role/access changes and password resets for employee accounts.
- MeetingSeriesController, MeetingScheduleController, MeetingRecurrenceController: CRUD.
  Series and schedule deletion deactivate records.
- MeetingOccurrenceController: CRUD, generate/{meetingSeriesId}, StartMeeting, EndMeeting,
  CancelMeeting, and RescheduleMeeting.
- MeetingParticipantController: validated CRUD, occurrence/{id}?includeRemoved=true, and {id}/restore.
  Removal is soft; restoration preserves the original record.
- MeetingAttendanceController: CRUD, mark, leave, occurrence/{id}, and summary/{id}.
- MeetingAgendaController and MeetingMinutesController: CRUD.
- MeetingModeMasterController and MeetingTypeController: list/get lookups.
- MeetingLookupController: active recurrence frequencies, employees, participant roles, invitation
  statuses and attendance statuses.

Requests/responses live in DTOs/Requests and DTOs/Responses, with series DTO files at DTOs/.
Common/ApiResponse.cs defines success, message, nullable data, errors, and timestamp.
Model-binding errors now use that envelope throughout the API. Series, schedule, recurrence, participant
and generation business validation also returns the envelope with HTTP 400; configuration and database
uniqueness conflicts return HTTP 409. Lifecycle validation and authorization use the same safe response envelope.
Other controllers' exception handling has not yet been standardized.

MeetingActionItem now has a controller and validated assignment/progress/history workflow; see the
latest feature entry above. A meeting-status lookup endpoint remains missing. Other selection endpoints are
implemented in MeetingLookupController.

ApplicationDbContext maps series, schedules, recurrence, occurrences, participants, agenda, attendance,
minutes, action items, and eight master entities through Configurations/.
No migration files/model snapshot exist; the project only declares a Migrations folder.
The live schema also has no __EFMigrationsHistory table. Database reconstruction by migrations is unverified.

SignalR/CallHub.cs implements room presence plus JoinMedia, LeaveMedia, SetMediaState and SendMediaSignal.
The lazy NgModule route /meeting-room/:id now includes verified WebRTC audio/video. The default mesh
supports four media participants. Cross-network deployment still requires provisioned and verified TURN.

## Database findings

- MeetingSchedule references MeetingSeries. StartDate is date; StartTime/EndTime are time without
  time zone. TimeZone is varchar(100), default Asia/Kolkata; location is varchar(250).
  Online/active flags have Y/N checks. The new UI preserves calendar/clock strings.
- The 18 MeetingParticipant columns match the current backend entity, with occurrence/employee,
  role/invitation/attendance foreign keys. The incorrect schedule/name/email participant fields
  described in the master prompt are absent from this entity.
- MeetingParticipant has an unconditional unique index on (MeetingOccurrenceId, EmployeeId).
  Create now checks active and removed records and returns HTTP 409 for either duplicate. Removed
  participants use explicit restoration with the original ID and history; the index remains unchanged.
- Occurrence scheduled start/end columns are timestamp without time zone. Their EF mapping now matches
  that type and preserves local clock values without database timezone conversion. Actual meeting times,
  schedule audit timestamps and other timestamp mappings still need review before lifecycle changes or
  migrations. Participant CreatedOn/ModifiedOn/DeletedOn mappings now match the existing timestamp type;
  new writes store UTC clock values without database session conversion. Historical values are not
  rewritten. Occurrences have no schedule reference or timezone snapshot.
- Neither recurrence per series nor occurrence per (series, date) has a database uniqueness constraint.
  Recurrence writes and generation now serialize through a series row lock. This protects those API
  workflows; manual occurrence CRUD and direct SQL can still introduce duplicate dates.
- Some database fields, including schedule flags/CreatedOn and several master flags, allow null
  while the C# properties do not. Existing records load; legacy/null imports may expose this discrepancy.
- MeetingMinutes has a unique occurrence relationship. Writes must respect employee/status foreign keys.
- Employees, MeetingExternalParticipant, MeetingTemplate, MeetingChecklist and MeetingAuditLog already
  exist. External participants have separate name/email fields and an occurrence relationship; do not
  overload the employee-participant table. Complete API/UI workflows for these tables were not found.

The 23 October schedule step changed only the frontend. The 31 October steps change API validation,
DTOs, services and the scheduled timestamp mapping. No entity fields, migrations or application database
schema were changed, and tests did not write application data.

## Verified status

“Verified” means only the checks stated below, not production readiness. Initial live reads returned
7 active series, 2 active schedules, 27 occurrences, 2 participants, 2 recurrence records, 8 meeting types
and 3 meeting modes. Agenda, attendance and minutes returned successful empty lists.

| Area | Status | Evidence / remaining work |
| --- | --- | --- |
| Frontend build | Verified working | Production build passes; 495.74 kB initial bundle, within budgets |
| API build | Verified working | Source build passes with zero warnings and zero errors; old recurrence nullable warning removed |
| Series | Verified API contracts | Create/edit/read, metadata preservation/clearing, recurrence eligibility and rejected writes tested against isolated PostgreSQL; administrator access or organizer ownership is enforced |
| Schedules | Verified local workflow and API validation | Browser CRUD verified on 23 October; validation and persistence tested on 31 October; administrator access or organizer ownership is enforced |
| Type/mode lookups | Verified reads | Live endpoints return expected fields |
| Recurrence | Verified API and Angular workflow | Validated editor, named choices, explicit schedule selection, generation count/results and retained history; backend covers daily/weekly/monthly/quarterly/yearly boundaries, repeats and concurrency |
| Occurrences/dashboard | Lifecycle verified | Start/end/cancel/reschedule rules, transactional audit history, attendance closure and detail-page controls are implemented; new actual/audit writes use explicit UTC clocks |
| Participants | Verified API and UI workflow | Occurrence context, named choices, add/edit/remove/restore, validation, concurrency and preserved history tested; administrator access or organizer ownership is enforced |
| Agenda/attendance/minutes | Core workflows implemented | Agenda planning/progress, attendance review/corrections and minutes finalization work; advanced approvals remain pending |
| Action items | Verified locally (6 Nov) | Assignment, assignee progress, completion, cancellation/reopening, overdue filtering and retained history |
| Meeting rooms | Presence and attendance verified | Authorized SignalR join/leave, live member list, reconnect, host end and persistent attendance intervals; real audio/video remains the next stage |
| Authentication/authorization | Shared accounts and meeting permissions verified | Administrator provisioning/reset/disable, forced password changes, organizer ownership, scoped reads, assigned host/co-host lifecycle control, session revocation, CSRF and route guards |
| Invitations/reminders/reports | In-app invitations and manual/automatic reminders implemented | Inbox and RSVP available; email, external guests, wider reports and incident integration remain pending |
| UI | Modernized workspace and authentication pages | Shared navy/teal workspace, responsive navigation, consistent forms/tables, named series fields, searchable dashboard and contextual participant links |
| Automated tests | Frontend, API and browser verified | 113 Angular tests, 181 HTTP/PostgreSQL tests and the expanded Chrome workflow pass; no new test package dependencies |

### Existing issues to address next

1. Shared employee accounts, scoped access, room attendance, agenda planning and minutes approval are
   implemented, including reviewed attendance outcomes. Advanced approval workflows remain pending.
2. Lifecycle actions, audit records and local WebRTC calls are implemented. Public media deployment
   still needs a server/domain and a verified TURN relay.
3. Series metadata is preserved, but template/department/description editing is not exposed in the UI.
   Audit actors now come from the authenticated employee, including the series form.
4. Recurrence edits add missing intended dates and retain existing meetings; schedule/rule edits do not
   reconcile older meetings or send notifications. Add scoped/paged list APIs as data volume grows.
5. Published invitations now record in-app delivery, opening and recipient responses separately.
   Email delivery remains pending; attendance corrections now retain their own audit history.
6. Attendance reports/CSV are implemented. Minutes/action exports, cross-meeting analytics and external-guest invitations remain pending.

## Completed step: schedule management

Added typed API/schedule models in src/app/core/models/, MeetingScheduleService in core/services/,
and the NgModule component/template/styles/tests in features/meetings/meeting-schedules/.

Updated app-module.ts and app-routing-module.ts, removed the duplicate participant declaration, added
navigation in app.html/app.css, and configured the app base path in angular.json.
Fixed the stale starter-title test and missing route/service test dependencies.

The form selects active series by name, validates dates/time order/timezone/lengths, retains input on
errors, handles ASP.NET validation responses, prevents duplicate actions and confirms deactivation.
Updates reload persisted data because the API update response has no schedule object.
Editing an unavailable/inactive series requires selecting an active series.

Scheduling does not generate occurrences, invitations, or a conference room. Those remain separate gaps.

### Test evidence

- All 30 frontend tests pass, including 19 new schedule cases covering payloads, invalid dates/times,
  fractional seconds, null update responses, retries, duplicate actions, lookup failures and deactivation.
- Production frontend build passes. API source build passes with one existing nullable warning; its
  build output/intermediate files were directed into the frontend .angular/api-audit/ directory.
- A real isolated headless Chrome session exercised create -> edit -> reload -> deactivate against
  the running Angular app/API. No uncaught browser exceptions occurred.
- Desktop (1366 px) and mobile (390 px) screenshots were inspected. The browser test ignored the local
  development certificate error only for that test session.
- PostgreSQL confirmed the changed times/online flag and final IsActive = 'N'.
  Test schedule **ID 5**, location **Development verification 1792758692409 Updated**, remains
  soft-deactivated by design. Original active schedules **2 and 4** remain active and unchanged.
- Temporary screenshots and browser test script are in .angular/cache/.

Manual verification: open Schedules, create a disposable schedule, edit it and refresh the page.
Try equal start/end times and an invalid timezone; saving should be blocked. Deactivate the test record
and confirm it disappears after refresh. In PostgreSQL, expect IsActive = 'N', not physical deletion.

## Development plan

1. **Completed 31 October: series/schedule contract hardening.** API validation, preservation of omitted
   series metadata and 48 HTTP/PostgreSQL regression tests are implemented. See the current step below.
2. **Completed 31 October: repair recurrence and occurrence generation.** Schedule selection,
   non-recurring behavior, local scheduled clocks, bounded recurrence and concurrency handling are
   implemented and tested, including quarterly and month-end/leap-year cases. See the completed step below.
3. **Completed 31 October: Angular recurrence and generation controls.** Active frequency/employee
   lookups, typed services/models, a validated editor, explicit schedule selection and refreshed occurrence
   results are implemented. The one-year Never horizon and retained meetings are explained in the form.
   Desktop/mobile browser verification used disposable series in an isolated database.
4. **Completed 31 October: participant context and UI modernization.** Added named role/status choices,
   occurrence-scoped participant lists, validation, explicit restoration and audit actors. Reused the
   employee lookup, preserved historical records, and modernized all six existing screens.
5. **Completed 1 November: personal administrator authentication.** The user confirmed this is a
   personal project and delegated the login-method choice. Added a single employee-linked administrator,
   protected sessions, default API authorization, guarded routes and server-derived audit identities.
   Shared-user organizer/host/participant permissions remain a future extension.
6. **Completed 1 November: lifecycle enforcement and controls.** Start/end/cancel/reschedule use verified
   state rules, locks, audit history and authenticated actors. General occurrence and attendance writes
   cannot bypass lifecycle rules. Details includes confirmations, rescheduling, cancellation and activity.
7. **Completed 1 November: employee accounts and meeting permissions.** Administrator provisioning,
   password reset, forced first password change, organizer-owned series, scoped occurrence reads, and
   host/co-host start/end controls are implemented. Account changes revoke existing sessions.
8. **Completed 4 November: room presence and small-group WebRTC.** Authorized signaling, real two-way
   audio/video, three-client mesh, device controls, cleanup and persistent attendance are verified.
   TURN credential generation is tested; hosted TURN and separate-network/device verification remain
   deployment work. Full attendance screens/corrections remain outstanding.
9. **Complete meeting records.** Add agenda/attendance/minutes screens, approval/finalization rules,
   action-item controller/UI, assignments, due dates and status tracking against the existing schema.
10. **Add invitations and reporting.** Use the separate external-participant table with access rules;
   configure delivery/reminders/reschedule notices, verify incident-integration requirements, then finish
   dashboards/reports and deployment configuration.

Continue one verified feature at a time, preserving the NgModule, service/DTO and PostgreSQL architecture.

## Completed step: API validation and safe series edits (31 October 2026)

The existing schedule API threw plain exceptions for invalid times, and series updates overwrote
optional metadata with null when the Angular form omitted it. This step fixes those verified gaps.

### API behavior

- Schedule create/update requires an explicit date, start time and end time; midnight is valid, and
  the end must be later on the same day. Invalid dates/times and flags return HTTP 400.
- A schedule must reference an active series with an active mode. Physical meetings require a location
  and online attendance disabled; online meetings require online attendance enabled; hybrid meetings
  require both online attendance and a physical location. Rules use the existing master names, not IDs.
  Custom mode names retain the explicit online/location settings until their rules are defined.
- Timezone input is an IANA identifier or UTC, up to 100 characters. Null/omitted/blank timezone uses
  the existing Asia/Kolkata default. Location is limited to 250 characters and trimmed; blank is null.
- Series requests validate prefix/title/department lengths, explicit Y/N flags, active type/mode,
  recurrence eligibility and the supplied employee's existence/active status. This does not authenticate
  that employee. A selected template must belong to the selected type and be active when newly assigned.
- Series responses now include meetingTemplateId, department and description. On update, omission
  preserves each field independently; explicit null clears it. Blank department/description also clear it.
  Changing the type checks a retained template against the new type. An unchanged retired template can
  remain linked while editing other fields; it cannot be newly assigned.
- Model-binding failures use ApiResponse with success=false, message, errors, null data and timestamp.
  Series/schedule business errors return HTTP 400; known database constraint failures receive safe
  responses, with HTTP 409 for uniqueness conflicts. Unexpected server errors are not disguised as validation.
- Existing database rows are not rewritten. Historical online schedules with online attendance disabled
  must be corrected when edited. No meeting records were created or changed by this step's tests.

### Files changed

API: Program.cs; Common/ApiValidationFilter.cs and RequestValidationException.cs;
MeetingSeriesController and MeetingScheduleController; their request DTOs; MeetingSeriesResponse;
MeetingSeriesService and MeetingScheduleService. Employee/template checks use parameterized EF scalar
queries against the inspected existing tables; no new entities or layers were introduced.

Frontend: optional series response fields, a schedule mode/location help message, npm test:api script,
scripts/api-contracts.test.mjs, and ignores for temporary API build output.

### Repeatable verification

Run npm.cmd run test:api from this directory. It builds the API into .angular/api-validation/, reads
only the schema from the configured database, creates a uniquely named csm_contract_test_* database,
seeds synthetic records and starts a separate API on an automatically assigned loopback HTTP port.
Its cleanup stops that API and removes only the database created by the test invocation, including on
test failure. It never sends requests to the normal API at port 7003 and never seeds the application database.

Prerequisites: restored .NET dependencies, .NET 8 runtime/compatible SDK, PostgreSQL client tools,
and a PostgreSQL role allowed to read the source schema and create/drop its own test database.
The default connection comes from the API's appsettings.json; CSM_TEST_SOURCE_CONNECTION can override it.
PG_BIN can override the PostgreSQL tools directory (otherwise the latest installed Windows version is used).
Connection credentials are passed to child processes through environment variables, not printed.

At this step: 48 API contract tests, 30 Angular tests, frontend production build and API build passed.
The recurrence nullable warning was subsequently removed in the step below. These API tests cover failed-write atomicity, metadata
preservation/clearing, malformed requests, foreign keys, flags, lengths, modes, recurrence permission,
timezones, midnight/fractional times, inactive records, soft deactivation and safe constraint responses.

## Completed step: recurrence and occurrence generation (31 October 2026)

Inspection confirmed that the old generator counted newly inserted records instead of intended dates,
so repeating a count-based request extended the series. It also selected the first schedule, lacked
quarterly support, used MAX(id) + 1 for meeting codes, and could loop indefinitely for invalid intervals.
The scheduled timestamp mapping could shift local times through the database session timezone.

### Verified behavior and contract

- Recurrence create/update validates an active recurring series, eligible meeting type, supported active
  frequency, interval 1..1000, frequency-specific fields and consistent end conditions. Weekly names
  are case-insensitive, deduplicated and stored Monday through Sunday. Numeric weekdays are rejected.
  One configuration per series is enforced by these API methods; existing duplicate configurations
  produce HTTP 409 at generation and must be resolved explicitly.
- POST /api/MeetingOccurrence/generate/{meetingSeriesId}?createdBy={employeeId} retains its route and
  adds optional meetingScheduleId. One active schedule is selected automatically; multiple active
  schedules require an explicit choice belonging to that series. The response is ApiResponse with
  data equal to the newly inserted count. Non-recurring series generate one date without a recurrence.
- Daily intervals start on the schedule date. Weekly intervals use Monday-based calendar weeks and
  skip selected weekdays before the start date. Monthly and quarterly dates keep the original target
  day, clamping shorter months without drifting; quarterly intervals count three-month periods.
  Yearly dates preserve the target month/day, including returning to February 29 in later leap years.
- Date endings are inclusive. Occurrences endings count intended dates, including dates already
  present in any status. Never means an inclusive one-year window anchored to the schedule start,
  not a rolling extension each time generation runs. Every configuration is bounded to 1000 intended
  dates; oversized date ranges and counts exceeding the calendar range return HTTP 400.
- Repeating an unchanged generation returns zero. Cancelled/completed meetings are preserved and occupy
  their dates. Existing rows are never updated by generation. Deleting recurrence does not delete
  occurrences. Editing dates/rules can add new intended dates while retaining earlier meetings.
- A transaction locks the series during recurrence changes and generation, and protects selected
  schedule rows against edits during generation. Concurrent generators for the same series serialize.
  Meeting codes use the actual database identity after insertion, not a predicted ID. Provisional
  codes remain inside the transaction. Legacy code collisions return HTTP 409 and roll back the batch;
  consumed identity values can leave gaps. Long IDs shorten only the prefix to fit the existing limit.
- Scheduled times remain local clock values in the existing timestamp-without-time-zone columns.
  Create/edit/reschedule accepts clock strings without Z/offsets, and rejects end <= start. Generation
  validates the schedule's IANA timezone; nonexistent or ambiguous daylight-saving times reject the
  entire batch before insertion. Scheduled status is resolved from the active master name, not ID 2.

### Verification and scope

The API builds with **zero warnings and zero errors**. All **101 API contract tests** pass, comprising
the previous 48 and 53 recurrence/generation cases in scripts/recurrence-contracts.mjs. Tests exercise
real HTTP requests and PostgreSQL transactions, including concurrent requests, rollback on code
collision, maximum code length, end-date/calendar boundaries, local clocks, and daylight-saving gaps
and overlaps. The disposable database uses America/New_York while tests also schedule Asia/Kolkata
meetings, exposing unintended timezone conversions. Cleanup removed the generated test database.

Source changes are in the recurrence request/controller/service, occurrence controller/service/interface,
MeetingOccurrenceConfiguration, RecurrenceRules, MeetingSeriesLock and the shared validation filter.
No packages or schema migrations were added. The Angular UI was not changed in this step; its prior
30 passing tests and production build remain the latest frontend verification.

The running Visual Studio API must be restarted to load the updated source. Tests used a separate
API process and never changed live schedules, recurrences or occurrences. Existing clock values are
not backfilled because historical intent cannot be inferred safely. Occurrences still lack a schedule
or timezone snapshot, so cross-timezone display/reporting needs a separate schema/contract decision.
Manual occurrence CRUD/direct SQL can still create duplicate dates; no new unique index is claimed.
Authentication, lifecycle transition enforcement and actual/audit timestamp handling remain open.

The Angular recurrence/generation workflow was subsequently completed in the step below.

## Completed step: Angular recurrence and generation workflow (31 October 2026)

The recurrence backend was present and verified before this step. Inspection confirmed that Angular
had no recurrence screen/service/model and no generation action, and that frequency/employee lookup
endpoints were missing. This step adds the workflow at /recurrence using the existing NgModule,
FormsModule, signals, service/DTO and PostgreSQL architecture.

### Behavior

- Select an active series by name. Recurring series can create/edit/remove their configuration when
  the meeting type allows it. Non-recurring series can generate one occurrence without a configuration.
- Frequencies use database IDs returned by GET /api/MeetingLookup/recurrence-frequencies. Only active
  Daily, Weekly, Monthly, Quarterly and Yearly values supported by the generator are offered. Retired
  frequencies on existing configurations require selecting a replacement before saving.
- Frequency-specific fields, whole-number intervals/counts, weekdays and end conditions are validated.
  Switching frequency/end type clears irrelevant fields. API validation/conflict messages retain input.
  The form explains month-end behavior, the 1000-date limit, the fixed one-year Never period and the
  distinction between saving rules and generating meetings.
- A single active schedule is selected automatically. Multiple active schedules require an explicit
  selection by date/time/timezone/location. Generation passes that schedule ID and the chosen employee.
  GET /api/MeetingLookup/employees returns only active employees' ID, name and code. No new default or
  hardcoded creator identity is introduced. This selection does not authenticate the employee.
- Generation is blocked while editing, while requests are pending, when recurrence is missing or
  duplicated, or when required selections are unavailable. Duplicate legacy configurations can be
  removed individually. Removing a configuration requires confirmation and preserves occurrences.
- Successful writes reload persisted data, including updates that return null data. Generation displays
  the added count, handles zero as a successful repeat/empty date window, and refreshes the series'
  occurrence table. Existing local date/time strings are displayed without browser timezone conversion.
- Failed initial loads or post-write refreshes block further mutations until Refresh succeeds. Users
  cannot switch series while the editor is open. A refreshed inactive series is cleared from selection.

### Files and verification

Frontend: features/meetings/meeting-recurrence/ component/template/styles/tests, recurrence models,
MeetingRecurrenceService, MeetingLookupService, MeetingOccurrenceService.generate, routing/module and
navigation. Backend: MeetingLookupController, its service/interface/response DTOs and DI registration.
Employees are read through an EF SQL DTO query against the existing table; no entity/schema changes.

- Production frontend build passed: **418.83 kB**, within the existing bundle/style budgets.
- **57 Angular tests passed**, including 27 new recurrence workflow cases. They cover request contracts,
  validation, retained input, null update responses, duplicate-action guards, lookup failures/retries,
  schedule choices, inactive series, retired frequencies, one-off generation and retained history.
- **103 API tests passed**, including two new lookup contract tests against real PostgreSQL. Deleted
  employees and deleted/unsupported frequencies are excluded; employee responses expose only selection fields.
- **One real Chrome workflow passed** against the Angular dev server and an isolated API/database:
  invalid interval rejection, monthly month-end creation, repeat generation adding zero, quarterly edits
  adding only missing dates, reload persistence, declined/accepted removal, retained occurrences, and
  one-off generation. No uncaught browser exceptions. Desktop/mobile screenshots were inspected, and
  a 390px mobile viewport had no page overflow. Tables scroll within their container.

Run npm.cmd run test:browser with the Angular dev server running. It reuses the API suite's schema-only
disposable database setup, seeds synthetic series/schedules, launches hidden headless Chrome with a
separate temporary profile, and forwards browser API requests exclusively to the test API. It does not
send writes to the API at port 7003. Cleanup stops the test API/browser and drops the generated database.
CHROME_BIN can override the Chrome executable; CSM_TEST_APP_URL can override the Angular page URL.
The forwarding rule expects this project's configured https://localhost:7003 API origin. Screenshots,
logs and temporary Chrome profiles are under .angular/cache/.

No new dependencies, schema changes, or application data writes were needed. Restart the API in Visual
Studio to load the new lookup controller before opening the page against the normal API. Authentication,
invitations, historical timezone snapshots, and lifecycle permissions remain separate planned work.

Participant context and restoration were subsequently completed in the step below.

## Completed step: participants and UI modernization (31 October 2026)

Source/schema inspection confirmed that the participant service already had a scoped read method but
the controller did not expose it. The form required raw IDs, defaulted CreatedBy to 1, and could bypass
the duplicate check when an employee had been soft removed. The original record still occupied the
database's unique occurrence/employee key. The implementation fixes that workflow without changing
the table or index.

### Participant API contract

- GET /api/MeetingParticipant/occurrence/{id} returns active participants for that occurrence;
  includeRemoved=true also returns removed records. Missing occurrence context returns a validation
  response. General/by-ID reads retain their existing active-only behavior.
- Responses retain the existing fields and add meeting title/code, employee name/code, role/status names
  and last-removal audit fields. Historical names remain readable even when a master record is retired.
- GET /api/MeetingLookup/participant-roles, invitation-statuses and attendance-statuses return active
  choices as {id, name}; IDs come from the inspected existing master tables.
- Create validates occurrence, active employee, active role/status choices, creator, lengths and flags.
  Both active and removed duplicates return HTTP 409. A removed duplicate instructs the client to Restore.
- Update requires an active ModifiedBy employee and preserves CreatedBy/CreatedOn. MeetingOccurrenceId
  and EmployeeId are immutable on an existing record, preventing reassignment of attendance history.
  Unchanged retired role/status selections may remain; newly assigned selections must be active.
- **Client contract change:** DELETE /api/MeetingParticipant/{id}?deletedBy={employeeId} now requires
  an active recording employee. It sets IsDeleted and the removal audit fields, preserving attendance.
  The Angular service supplies the parameter; other clients must supply it too.
- POST /api/MeetingParticipant/{id}/restore takes {modifiedBy: employeeId}. It requires an active actor
  and participant employee. Restoration reuses the ID and preserves creation metadata, role/status
  selections, remarks, join/leave times and the last-removal audit fields. ModifiedBy/ModifiedOn record
  restoration. An already active record returns HTTP 409. This is not a complete audit-event history.
- Participant mutations lock the occurrence inside a transaction. Concurrent adds/restores cannot create
  multiple active rows through these endpoints. The existing database unique index remains the final
  constraint; no migration or relaxation of uniqueness was introduced.
- Participant creation/modification/removal audit writes explicitly store UTC clock values in the
  existing timestamp-without-time-zone columns. Tests use a different database timezone. Historical
  values and JoinTime/LeaveTime are preserved; other modules' timestamp semantics remain separate work.

### Participant UI and visual changes

The participant page opens directly from dashboard/details links or through its occurrence selector.
Named employee/role/status choices replace raw-ID inputs. Recorded by is selected explicitly and is
used for create/edit/remove/restore. Active and Removed views, contextual counts, search, confirmation
on removal, and restored-record feedback are implemented. Updates reload server data. Failed loads
block mutations; route changes cancel stale list requests, and open forms block manual context changes.

All six screens now share CSS tokens, system sans-serif typography, a navy navigation panel with teal
accents, consistent panels/buttons/inputs/tables, focus indicators, status badges and scrollable tables.
The app shell includes breadcrumbs, an actual current date, a skip link and mobile navigation with
expanded state, backdrop dismissal and Escape handling. No external fonts, icon packages or images
were required; the small illustrations/icons are native SVG.

The dashboard has actual API-derived counts, title/code/location search, status filtering and working
meeting/participant links. Occurrence responses now include the series title. Meeting series displays
type/mode names, and its Deactivate label matches the existing soft-delete behavior. Meeting details
provides real meeting information, a contextual participant action and any stored external meeting link.
Buttons for unavailable modules and the unimplemented room route are no longer shown.

### Verification and remaining work

- API build: **zero warnings and errors**.
- Angular production build: **442.84 kB** initial bundle, within the unchanged budgets.
- **78 Angular tests passed**, including participant contracts, forms, validation, retained input,
  historical selections, contextual reads, stale-request cancellation, failure recovery, restoration,
  dashboard filters and navigation targets.
- **124 HTTP/PostgreSQL tests passed**, including 21 participant cases covering named lookups, rejected
  writes, scoped reads, immutable identity, explicit audit actors, UTC clocks, historical selections,
  removal/restoration and concurrent requests.
- The expanded **Chrome workspace workflow passed**: recurrence regression, participant add/edit/remove/
  restore with preserved IDs and attendance status, contextual dashboard/details navigation, dashboard
  filters, page reloads, mobile menu behavior and viewport overflow checks. All six pages were visited;
  desktop and mobile screenshots were inspected. No uncaught browser exceptions occurred.
- Tests created disposable databases and separate API/browser processes. Both databases were removed
  after their runs. No application records or schema were changed.

Use npm.cmd run test:browser to repeat the combined workflow. Its participant/UI checks are in
scripts/verify-participants-ui.mjs and API checks in scripts/participant-contracts.mjs. Screenshot/log
artifacts are in .angular/cache/, including modern-dashboard-desktop.png and modern-participants-mobile.png.

The normal API at https://localhost:7003 still returned HTTP 404 for the new participant-role lookup at
verification time, so restart the API in Visual Studio to load these changes. The Angular server already
serves the refreshed UI. Authentication remains the next task: Recorded by is client-supplied selection,
not proof of identity; role assignments/status edits are not yet permission-enforced.


## Completed step: personal administrator authentication (1 November 2026)

The existing source had no authentication scheme, sign-in provider, account table or route guards.
Employees have a unique EmployeeCode but non-unique Email. ParticipantRoleMaster describes roles within
meetings and cannot identify a login administrator. The user confirmed this is a personal project and
asked us to choose the necessary approach. The implementation therefore supports one administrator
with full access to this personal workspace. There is no public signup or default username/password.

### Start using it

1. The additive Database/001-local-auth.sql migration has already been applied to the configured local
   database. For another database, run npm.cmd run db:auth before starting the API. It only creates
   AppAccount, AppSession and their constraints/index; existing meetings and employees are untouched.
2. Restart the API in Visual Studio using the https launch profile. Angular has already been restarted
   on port 4200 with the new same-origin proxy. Restart npm start after future proxy configuration edits.
3. Open http://localhost:4200/CorporateSafetyMeeting.Web/login. When no account exists, it shows setup.
   In Development the API generates a random key at CorporateSafetyMeeting.API/.local/setup.key
   (inside the API project containing Program.cs). Open that file locally and paste the key into setup.
   The key is never served by the API or logged, and .local/ is ignored by Git.
4. Choose your username and a password of 12?128 characters. Supply your name/email. Optionally enter
   an existing active employee code; leaving it blank creates an employee for you. Setup is transactional
   and permits only one owner, even under concurrent requests. The local setup key is removed on success.
5. Sign in with the new credentials. Account settings (under your name in the sidebar) lets you change
   your password. A password change signs out every device; normal Sign out revokes the current session.

No administrator account or password was created in the application database by this development work.
A temporary API process verified the new schema and local setup-key generation, then was stopped.
The older Visual Studio API process at port 7003 still needs its restart to expose the new auth endpoints.

### Access and session behavior

- ASP.NET Core cookie authentication and PasswordHasher are supplied by the existing shared framework;
  no new npm/NuGet packages were introduced. Passwords use the framework's salted PBKDF2 format with
  210,000 iterations. Password hashes and session IDs are never returned in profile responses.
- The cookie is HttpOnly, SameSite=Strict, and Secure outside Development. Sessions have an absolute
  eight-hour limit, no sliding renewal, and are stored in AppSession. Every HTTP request checks the
  session, enabled account and active employee. Expired, removed, or disabled identities fail closed.
- Five incorrect passwords lock the account for 15 minutes; a fixed limiter additionally caps credential
  requests at 60/minute. Login failures use a generic response. Password-change failures count too.
- Only GET /api/auth/session and POST /api/auth/setup and /login permit anonymous callers. All existing
  workspace controllers and SignalR connections require Administrator by default. Anonymous API calls
  return JSON HTTP 401; denied permission/token checks return HTTP 403 rather than HTML redirects.
- Session initialization issues an ASP.NET antiforgery token. All unsafe /api requests, including login
  and setup, require X-CSRF-TOKEN plus the antiforgery cookie. Tokens stay in Angular memory; passwords,
  sessions and bearer tokens are not persisted in localStorage/sessionStorage. Responses use no-store.
- Angular guards restore identity before loading workspace routes and return visitors to their requested
  local route after sign-in. The interceptor handles expired sessions and adds CSRF tokens only to API
  requests. A failed sign-out request leaves the session visible so the user can retry.
- AuditActorFilter runs before model-state validation and supplies the current employee for CreatedBy,
  ModifiedBy, DeletedBy, CancelledBy and the relevant preparation/approval actor fields. Legacy actor
  properties/query parameters remain accepted for compatibility but cannot choose another employee.
  Participant EmployeeId, attendance subject IDs and presenter assignments remain business selections.
- Participant/recurrence Recorded by fields are read-only. Series no longer uses hardcoded CreatedBy=1.
  Meeting-specific roles do not grant login access. Multi-user membership/host checks remain planned.

### Hosting and operational limits

The app now calls /api through the same origin to avoid cross-site session cookies. proxy.conf.json
relaxes only the local development certificate check between Angular and https://localhost:7003.
Production needs HTTPS and a same-origin reverse proxy for /api and /callHub. If TLS terminates upstream,
configure trusted forwarded headers or use HTTPS to the API; never broadly trust forwarded headers.
Persist/protect ASP.NET Data Protection keys when deploying or running multiple instances. They encrypt
session/antiforgery cookies and are not stored in the source repository.

Production does not generate a setup file: explicitly supply a strong Authentication__SetupKey secret
(at least 32 characters) for initial provisioning, then remove that setting. Existing accounts keep
setup closed on restart even if the old key is still configured. Password recovery/email reset and
shared accounts are not implemented; Account settings supports changing a known password.
The empty SignalR hub has connection authorization and closes connections on ticket expiration;
future media/host methods still need operation-specific authorization and revocation handling.

### Verification

- API source builds with zero warnings/errors; Angular production build is 466.09 kB within budgets.
- 85 Angular tests cover the existing workflows plus shared session initialization, CSRF headers,
  external-request isolation, expiry redirects, logout/password-change state and safe return routes.
- 129 HTTP/PostgreSQL tests cover authenticated recurrence/participant regressions, anonymous access,
  credential failure/lockout, employee/account deactivation, session expiry/replay, actor spoofing,
  CSRF rejection and password-change revocation.
- npm.cmd run test:auth-setup verifies invalid/missing keys, missing CSRF, weak passwords, retired/missing
  employee mappings, rollback without employee creation, concurrent setup and automatic employee creation.
- npm.cmd run test:browser exercises setup/sign-in, invalid credentials, guarded deep links, password
  change, logout and the existing recurrence/participant/navigation workflows in real headless Chrome.
  It checks desktop/mobile overflow and captures auth-setup-*, auth-login-* and modern-* screenshots in
  .angular/cache/. The development error overlay is now also a test failure.

API/browser tests use separate processes and schema-only disposable databases, never application data.
The test API runs in Production over loopback HTTPS to exercise Secure cookies. Its test client relaxes
certificate validation only for that isolated loopback endpoint, with no global TLS bypass. Browser API
requests are intercepted and sent only to that test API. Separate per-process build directories avoid
collisions between test runs. Every generated database is dropped during cleanup.

Reference: [ASP.NET Core cookie authentication](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/cookie?view=aspnetcore-8.0)
and [antiforgery protection](https://learn.microsoft.com/en-us/aspnet/core/security/anti-request-forgery?view=aspnetcore-8.0).


## Completed step: meeting lifecycle controls (1 November 2026)

Inspection confirmed that existing StartMeeting/EndMeeting/CancelMeeting methods used fixed IDs,
rescheduling could reset actual timestamps on terminal meetings, and general occurrence PUT/DELETE
could bypass the intended workflow. MeetingAuditLog already existed but was unused. All occurrence
and attendance timestamp columns are timestamp without time zone; implicit timestamptz writes could
shift clock values according to the database session timezone.

### Transition rules

| Current state | Start | End | Cancel | Reschedule |
| --- | --- | --- | --- | --- |
| Draft | Rejected | Rejected | Cancelled | Scheduled |
| Scheduled | Active | Rejected | Cancelled | Scheduled |
| Active | Rejected | Completed | Rejected | Rejected |
| Completed / Cancelled / Closed | Rejected | Rejected | Rejected | Rejected |

Starting/rescheduling requires an active series and an unstarted occurrence with no actual/cancellation
metadata or recorded participation. Cancellation requires an unstarted Draft/Scheduled occurrence and
a reason of 1 to 500 characters. Ending requires a consistent Active occurrence with a recorded start.
An inactive series can still have its unstarted occurrences cancelled and its active occurrences ended.
Retired/unknown statuses and inconsistent timestamps fail closed. Target status IDs are resolved from
exactly one active master row named Active, Completed, Cancelled or Scheduled; numeric IDs are not fixed.

Starting is a manual administrator operation and records the current time, including an early start.
It does not launch a conference. Closed is treated as terminal; this step does not add a close/archive
operation or reopen completed/cancelled meetings.

### API, audit history and persistence

- The four existing lifecycle routes remain. Bad inputs return HTTP 400, missing meetings return 404,
  and invalid/stale transitions return 409 using the shared response envelope. Unexpected failures use
  the existing generic server-error response instead of exposing exception text.
- Every mutation locks its occurrence. Planning changes and start also lock the parent series in the
  same order as occurrence generation. State is checked after locking, so simultaneous start/start or
  start/cancel requests cannot both succeed. End and attendance mutations share the occurrence lock.
- Successful lifecycle changes write old/new JSON snapshots, action, authenticated employee and time
  to MeetingAuditLog in the same transaction. Failure to write the audit rolls back the meeting and
  attendance changes. GET /api/MeetingOccurrence/{id}/history returns scoped, named history.
- Occurrence responses now include allowedActions, cancellation details and modification metadata.
  These fields drive the UI; the API revalidates each request regardless of what the browser displayed.
- CancelledBy/ModifiedBy/ChangedBy come from the signed-in employee. Generation also resolves its actor
  directly on the server; legacy createdBy query values are ignored and are no longer required.
- Actual/cancellation/modification clocks and new occurrence/attendance creation clocks explicitly store
  UTC in the existing timestamp-without-time-zone columns. No historical values were rewritten or
  guessed. The UI shows recorded clocks without browser timezone conversion and labels this convention.
- Rescheduling changes one occurrence, preserves identity/creation data and never clears actual or
  cancellation history. Omitting PhysicalLocation preserves it; explicit null/blank clears it. Times
  remain local clocks without a Z/offset and end must follow start. A no-op reschedule is rejected.
- Moving onto another occurrence's date is rejected, including cancelled occurrences. Old dates stored
  by new reschedule audit events remain reserved, so regeneration cannot recreate a moved meeting's
  original slot. The same occurrence may move back to its own date. Legacy reschedules without usable
  audit snapshots cannot be reconstructed automatically. No uniqueness constraint was added or removed.
- General create permits only Draft/Scheduled. PUT is limited to pristine Draft/Scheduled records,
  cannot change series/code/status, and records planning changes in the audit log. DELETE is limited to
  unused Draft records; existing foreign keys protect related records and audit history from deletion.

The database schema and application records were unchanged by development/testing. This step reuses
MeetingAuditLog and the existing timestamp columns; it does not require a new database migration.

### Attendance boundary

EndMeeting closes only attendance rows with JoinTime and no LeaveTime, using the exact same clock as
ActualEndDateTime. Duration is calculated in whole elapsed minutes; already closed rows and rows with
no join time are preserved. A future join/start blocks ending rather than producing negative durations.

Existing attendance create/update/mark/leave/delete endpoints now require an active meeting and use
its lock. A concurrent mark either commits before End and is closed by it, or is rejected afterward.
Duplicate marking preserves the original join; repeated leave cannot overwrite the first leave time.
Manual updates cannot reassign the employee/occurrence, validate times/selections, and calculate duration
from join/leave instead of trusting a supplied total. Recorded participation cannot be physically deleted.
Manual timestamp inputs are UTC clocks (Z or an unspecified UTC clock); explicit nonzero offsets are
rejected. Later work added room visit intervals and reviewed attendance outcomes (see above).
Legacy MeetingParticipant join/leave history is not merged into MeetingAttendance.

### UI and verification

Meeting details now includes Start/End confirmations, a cancellation reason form, local rescheduling
fields, cancellation metadata and a named activity timeline. Input is retained on errors. A 409 reloads
eligibility/history; a failed refresh blocks further actions until a successful reload. Route changes
cancel stale reads, and responses from a previous meeting cannot update the new meeting's view.

- API builds with zero warnings/errors; Angular production build: 477.66 kB, within unchanged budgets.
- 95 Angular tests pass, including confirmation, validation, local clocks, cancellation payloads,
  duplicate-submit prevention, conflict recovery, failed refresh and route-change behavior.
- 167 HTTP/PostgreSQL tests pass, including the full 24-case transition matrix, invalid bodies, retired
  target master, identity preservation, general CRUD bypass attempts, UTC clocks under a different DB
  timezone, generation/reschedule races, original-slot retention, attendance races and forced audit
  rollback. Authentication/recurrence/participant regressions remain included.
- The expanded real Chrome workflow passes all four actions, retained audit history, attendance closure,
  cancellation persistence and stale-state recovery, together with earlier setup/auth/meeting workflows.
  Desktop/mobile layouts were inspected and have no page overflow. Screenshots are in .angular/cache/
  with lifecycle-reschedule-*, lifecycle-completed-desktop.png and lifecycle-cancelled-mobile.png.

Run npm.cmd test -- --watch=false, npm.cmd run test:api and npm.cmd run test:browser. API/browser tests
use disposable databases and separate API processes; cleanup removes only their generated databases.
Restart the API in Visual Studio to load the new routes/contracts, then open an occurrence from the
Dashboard. Angular serves the updated details screen automatically. Shared employee accounts and
meeting-specific permissions are the next stage; media and invitation delivery remain pending.

Timestamp reference: [Npgsql date/time handling](https://www.npgsql.org/doc/types/datetime.html).

## Completed step: employee accounts and meeting permissions (1 November 2026)

The existing authentication supported only account ID 1 and treated every signed-in identity as the
administrator. The project now supports separate employee accounts without changing the original owner,
meeting records or employee assignments. No real employee accounts are provisioned by development tests.

### Administrator workflow

Open **Employee accounts** from the navigation. Select an active employee without an existing account,
choose a unique username, Employee or Organizer role, and a temporary password of 12-128 characters.
Share credentials privately. The application does not send email. The employee must replace that
password before any workspace API or page can be used; reusing the temporary password is rejected.
Changing a password signs out every session for that account only.

The administrator can edit access, disable/re-enable sign-in and reset a forgotten employee password.
Access changes and resets revoke existing sessions, and resets clear the login lockout. A reset does
not re-enable a disabled account. Employee identity and username remain stable. The owner cannot be
demoted, disabled or reset through account administration; their known-password change remains under
Account. Self-service email recovery and an owner-forgot-password flow are not implemented.

### Access rules

| Capability | Administrator | Organizer | Employee |
| --- | --- | --- | --- |
| Account provisioning, access edits and recovery | Yes | No | No |
| Create a series | Yes | Yes; becomes its organizer | No |
| Series/schedule/recurrence management and generation | All | Own series only | No |
| View occurrence details and lifecycle history | All | Own series or active participant assignment | Active participant assignment |
| Manage participants, including host assignments | All | Own series only | No |
| Start/end an eligible occurrence | All | Own series, or assigned Host/Co Host | Assigned Host/Co Host |
| Cancel/reschedule an eligible occurrence | All | Own series only | No |
| Existing agenda/minutes/manual attendance APIs | Yes | No | No |

Organizer ownership uses immutable MeetingSeries.CreatedBy and the signed-in employee. A participant
role never grants a workspace Organizer or Administrator role. Host and Co Host are the exact active
names found in the existing ParticipantRoleMaster; numeric IDs are not hardcoded. Presenter, Participant
and Observer assignments grant read access only. Removed assignments and retired roles grant no access.
Restoring an eligible assignment restores its meeting access. Invitation status is bookkeeping and does
not serve as an authentication or acceptance check.

Lists are scoped in database queries. Detail, history, direct mutation and parent-change requests also
check ownership/membership; unavailable resources return 404, while forbidden actions on a visible
meeting return 403. Occurrence responses contain permission-filtered allowedActions and
canManageParticipants. Lifecycle checks are repeated under the occurrence lock so participant removal
cannot race a host transition. The server supplies audit actors before model validation, including when
an older client omits those fields. Frontend guards and navigation reflect the server permissions.

The default API/hub policy remains administrator-only; only the implemented shared routes opt into
workspace/planner policies. SignalR rooms, self-service attendance and live media are the next stage.

### Schema and operation

Database/002-shared-accounts.sql extends AppAccount with Role, MustChangePassword and a sequence for
additional IDs. It removes the original single-ID constraint, preserves ID 1 as the sole administrator,
and retains unique employee and normalized-username constraints. The script is transactional and
repeatable. npm.cmd run db:auth applies 001 followed by 002; tests apply both to disposable schema clones.
Existing meeting and employee tables are unchanged. Restart the API after applying the scripts.

### Verification

- Angular account form and route tests cover provisioning validation, duplicate submission prevention,
  error recovery, secret clearing, owner protection and forced-password/role guards.
- Separate HTTP cookie sessions cover ownership, cross-account reads and writes, parent reassignment,
  host/co-host controls, retired/removed assignments, forced password changes, resets, session revocation,
  protected owner access, CSRF and anonymous callers.
- Chrome verifies account provisioning, forced password change, scoped dashboard/navigation, host
  controls, administrator reset/disable and desktop/mobile layouts against a disposable database.
- Existing recurrence, participant, lifecycle and authentication regression suites remain required.

Authorization follows the existing cookie sessions and ASP.NET policies; reference:
<https://learn.microsoft.com/en-us/aspnet/core/security/authorization/policies?view=aspnetcore-8.0>.

Final checks: **106 Angular tests**, **174 API tests** (one setup-only case skipped in that run),
the separate **first-run setup test**, **Chrome workflow**, and **493.80 kB production build** all pass.
The shared-account schema was applied to the configured application database and reapplied successfully;
existing account identities/passwords and meeting/employee record counts were verified unchanged.
Restart the API in Visual Studio, sign in as the owner and open Employee accounts to provision people.

## Completed step: authorized meeting rooms and live attendance (4 November 2026)

An Active occurrence now has an **Open meeting room** link on its details page. The lobby requires an
explicit Join room action. Connected users see the live attendee list, their accumulated minutes and
visit history. Leaving and rejoining preserves earlier visits. Multiple tabs for one employee appear
as one attendee and share one open visit. A host, co-host, organizer or administrator with existing
end permission can confirm **End meeting for everyone** from the room.

The room is a lazy-loaded NgModule, keeping the initial production bundle below the existing 500 kB
warning budget. Desktop and 390 px mobile layouts were visually checked. This presence stage has now
been extended with the audio/video implementation documented below. Devices remain off until requested.

### Authorization and connections

- /callHub uses the Workspace policy. Anonymous and temporary-password sessions cannot connect.
- JoinMeeting accepts only an occurrence ID; identity and employee ID come from the verified session.
- Join and heartbeat revalidate the account/session, employee, membership and meeting lifecycle.
  Private RoomUpdated pushes revalidate the recipient rather than trusting SignalR's cached identity.
- The room list contains only connected employee IDs/names and the caller's own visit information.
  Session IDs, connection IDs, passwords, invitation records and private attendance remarks are omitted.
- Membership removal, session revocation and meeting completion are reconciled every two seconds.
  RoomClosed removes the roster/controls. An idle connection expires after 45 seconds without the
  client's 15-second heartbeat. Reconnection joins again under current authorization.
- Browser Origin is checked for every hub transport, including WebSockets. Room:AllowedOrigins can
  configure the production origin; defaults are http://localhost:4200 and https://localhost:4200.
  Keep the app and hub behind the same origin/proxy. Non-browser clients authenticate with cookies.

### Attendance persistence

Database/003-meeting-rooms.sql adds MeetingRoomPresence and MeetingAttendanceInterval. Presence rows
are transient, while intervals remain attendance history. No existing meeting or employee schema is
altered. The migration was applied and reapplied successfully, preserving existing record counts.
npm.cmd run db:update applies all five scripts; the older db:auth command remains an alias.

All room attendance writes serialize with lifecycle operations through the occurrence row lock.
One interval remains open across simultaneous tabs. The final departure closes it; a later join opens
a new interval. DurationMinutes is the floor of the sum of visit durations, excluding gaps. The first
join time is preserved. New timestamps use UTC clocks in timestamp-without-time-zone columns, matching
the previously established attendance convention. Present is resolved from one active master name.

Ending a meeting closes open intervals, attendance summaries, the occurrence and its audit event in
one transaction. A failed audit write rolls them all back. General attendance update/mark/leave cannot
overwrite room intervals. Existing attendance with recorded manual timestamps or approval is not
silently converted; joining that record requires administrator review. A dedicated audited correction
workflow for room intervals remains future work.

A normal disconnect closes the final connection's visit. Expired connections and orphaned visits close
at their last verified heartbeat. A new API process detects previous-instance presence and reconciles
it. This implementation supports **one API instance**; shared real-time hosting/backplane and distributed
presence ownership are required before running multiple API instances against the same database.

### Verification and operation

- API build: zero warnings/errors. Production app: 495.74 kB initial plus a 69.92 kB lazy room bundle.
- 113 Angular tests pass, including duplicate join prevention, leave/cleanup, reconnect, revoked access,
  failed joins, stale events and cancellation while a connection is starting.
- 181 HTTP/PostgreSQL/SignalR tests pass; the setup-only case remains conditionally skipped in this run.
  Real WebSockets and long polling cover membership, origin checks, multi-tab joins, presence updates,
  rejoin totals, departure, host end, transactional rollback, revoked sessions and lease/restart cleanup.
- Chrome verifies the lobby, two-user presence with a separate authenticated SignalR client, leave/rejoin,
  host confirmation/cancellation, remote meeting-end events and persisted intervals. Its intercepted
  transport uses long polling against the disposable API. Existing workspace/browser workflows pass.
- Verification uses isolated databases; no sample room attendance was written to the application database.
- The Angular dev server and updated API were started locally; /api/auth/session returned HTTP 200.

The WebRTC work described below completes the next development task. Meeting invitations and the
full records workflow remain later stages. See Microsoft documentation for [SignalR security](https://learn.microsoft.com/en-us/aspnet/core/signalr/security?view=aspnetcore-8.0)
and [connection authorization](https://learn.microsoft.com/en-us/aspnet/core/signalr/authn-and-authz?view=aspnetcore-8.0).

## Completed step: working WebRTC audio/video (4 November 2026)

The room now has camera/microphone, audio-only and listen-only entry, local preview, remote video,
mute/unmute, camera stop/restart, explicit playback when autoplay is blocked, media disconnect and
connection retry. Attendance remains independent of media. The modern room layout works at desktop
and 390 px mobile widths. No camera or microphone opens until an explicit action.

MeetingMedia creates one peer connection per other caller using send/receive audio/video transceivers,
serialized perfect negotiation, early ICE buffering, collision handling and bounded ICE restarts.
Leaving, navigating, reconnecting, session/access removal and host completion stop tracks and close
connections. A permission request resolving after cancellation cannot revive capture. Rejoining a room
requires an explicit media action again. No production debug globals or synthetic media are included.

CallHub forwards typed SDP/ICE messages only between active media participants in the same occurrence.
MeetingRoomMedia revalidates both endpoints, locks the occurrence against lifecycle changes, derives
sender identity, rejects malformed/oversized messages and limits signaling to 160 messages per ten
seconds per media endpoint. Connection/session IDs stay private. One media endpoint per employee
prevents duplicate-tab audio; additional tabs may still share attendance. No new schema is required.

Physical meetings remain attendance-only, with their location visible. Online/Hybrid modes require
an active mode master and no disabled online flag in any series schedule. The occurrence table has no
source-schedule FK, so this deliberately conservative check includes inactive schedules; no schedule
means the explicitly configured series mode governs a manually created occurrence. A disabled flag
blocks signaling and removes existing media endpoints while preserving attendance.

The mesh defaults to four media participants (WebRtc:MaxPeers, clamped 2–6). Live state belongs to one
API instance. Larger meetings need an SFU; multiple API instances need distributed coordination.
WebRtcConfiguration supports STUN URLs and coturn shared-secret TURN credentials, valid for 12 hours.
The shared secret remains server-side. No external ICE service is configured by default. The guide
explains configuration, HTTPS/proxy requirements, relay-only validation and the deployment limits.

### Verified evidence

- API build has zero warnings/errors. Production Angular build: 497.60 kB initial, 89.34 kB lazy room.
- 129 Angular tests pass, including permission/cancellation races, reconnect cleanup, early signals,
  offer collisions, ICE buffering, device replacement, bounded retries and autoplay recovery.
- 187 API/PostgreSQL/SignalR tests pass; one setup-only test is intentionally conditional. Five media
  tests also pass with relay-only TURN configuration, validating HMAC credentials and secret omission.
- Real WebSocket tests cover signaling isolation, server sender identity, malformed input, capacity,
  duplicate devices, removed membership, session revocation, host end and rate limiting.
- Three independent Chrome processes exchange real WebRTC using synthetic devices. During a
  three-second sample, the first two clients decode 49 and 52 additional remote video frames;
  received audio energy increases on both. Muting produces effectively silent received audio.
  The test also verifies a three-person mesh, listen-only upgrade to camera/microphone, permission
  denial, autoplay recovery, camera replacement, actual ICE restart with changed SDP, leave/rejoin,
  host-end track/connection cleanup, and persisted start/end timestamps and attendance visits.
- The existing browser workflow passes (authentication, accounts, recurrence, participants, lifecycle
  and room attendance). All browser/API fixture writes use disposable schema-cloned databases.
- npm.cmd run test:webrtc reproduces the media test. Its evidence JSON and desktop/mobile screenshots
  are under .angular/cache. Browser signaling uses intercepted long polling; media is real WebRTC.
- The updated local API and app return HTTP 200. Physical devices, other browser engines and TURN
  traffic between separate networks are not covered by these automated local tests.

Next: provision and verify a TURN relay before relying on calls across networks. For application
features, inspect and complete agenda/minutes/action items and attendance review against the existing
schema before proceeding to invitations and reports. Screen sharing and recording remain separate work.

## Completed step: local TURN verification and deployment preparation (5 November 2026)

TURN now has a reproducible local media test, beyond credential-generation tests. Three independent
Chrome profiles are forced to use a Pion TURN relay on loopback. Both UDP and TCP runs pass: every
selected candidate pair uses relay candidates, and the selected relayProtocol matches the requested
transport. Incoming audio energy and decoded video frames increase on both senders/receivers.
Wrong passwords and expired credentials cannot allocate a relay. The tests also cover three-person
media, controls, permission denial, autoplay recovery, actual ICE restart, departure/rejoin, physical
meeting attendance-only behavior, host completion and saved attendance. All fixture writes remain in
disposable databases, removed after each run.

Run these from the Web directory with Angular already serving on port 4200:

~~~powershell
npm.cmd run setup:turn
npm.cmd run test:turn
npm.cmd run test:turn:tcp
npm.cmd run test:turn-config
~~~

setup:turn verifies the pinned official Go archive checksum before extracting it into .local-tools/turn,
outside Angular's automatically pruned build cache.
Go verifies the pinned Pion modules with go.sum and its checksum database. No global install, PATH edit,
firewall rule, Docker installation or system service is created. The test relay accepts only loopback
clients/peers and stops with its parent. Only the isolated relay-test browser profiles enable Chromium's
loopback WebRTC interface switch; normal browsers and direct-call testing keep their existing settings.

Evidence: .angular/cache/webrtc-relay-udp-evidence.json and webrtc-relay-tcp-evidence.json include media
counters plus selected routes at initial connection, three-person participation, ICE restart and rejoin.
The fixture's two Go tests cover identity expiry/format and loopback-only permissions. Three Node tests
cover deployment configuration agreement, invalid input and preserving existing secrets.

Final verification also exposed and fixed a heartbeat/end race: a heartbeat arriving after the end
transaction but before the room broadcast now reconciles closure and returns the completed state,
instead of rejecting the heartbeat with a lifecycle error. Regression coverage checks WebSocket and
long-poll room closure, cleared media/presence, saved attendance and the browser's completion message.
The updated full suites pass: 131 Angular tests and 188 API tests, with one conditional setup test skipped.
The direct-media browser regression and production Angular build also pass (497.60 kB initial bundle).
The API running under Visual Studio needs a restart to load the backend change.

deployment/coturn contains an official-image Compose template and a practical server runbook.
configure:turn generates matching private coturn/API configuration, a fresh shared secret, NAT mapping,
bounded relay ports and TLS paths. It does not print the secret, overwrite an existing setup or deploy
anything. The official image tag was checked against the registry; the Linux container/TLS deployment
has not been run on this Windows machine. See [deployment instructions](deployment/coturn/README.md)
and [local relay test notes](tools/turn-test/README.md).

The learning guide is updated in Markdown, Word, HTML and PDF. npm.cmd run docs:webrtc regenerates the
Word/HTML copies with Python and exports PDF through an isolated Chrome process. Export waits for the
complete document and fonts before printing; the verified PDF contains nine pages.

Remaining for internet calling: an actual public server/domain, trusted TLS certificate, reachable
listener/relay ports, API environment configuration and a successful two-device test across separate
networks. Local UDP/TCP verification is complete; public TURN/TLS and physical-device verification are
still pending. No public relay credentials or settings were applied to the normal development API.

## Completed step: attendance review (5 November 2026)

Local development continues without a public server. Inspection confirmed that live room attendance
and visit intervals already existed, alongside administrator-only manual attendance endpoints. There
was no post-meeting attendance page, and the legacy summary assumed that status IDs were always 1-4.
At that inspection, agenda, minutes and action-item services lacked completed frontend workflows.
Agenda planning and minutes were subsequently completed on 6 November; see the latest entries above.

Open a meeting's details and choose **Review attendance**. The same link appears in the room when
the meeting ends. The new lazy-loaded page supports name/code search, recording-state filters,
expandable visits, desktop/mobile layouts and explicit loading, empty and error states.

| Signed-in user | Attendance review access |
| --- | --- |
| Administrator | All records for an existing occurrence |
| Organizer who owns the series | Full occurrence roster and recorded history |
| Assigned Host / Co Host | Full occurrence roster and recorded history |
| Other assigned participant | Their own records and totals only |
| Unrelated or removed participant | Meeting resource not found |

The API enforces this scope on every GET to `/api/MeetingAttendance/review/{meetingOccurrenceId}`.
The response is marked `no-store`; a failed refresh clears previous data in the browser. The other
manual attendance endpoints retain their existing administrator-only access. Review does not expose
private remarks, emails, session IDs or connection IDs, and does not modify records.

The page reads a consistent database snapshot. Current assignments without attendance appear as
**Not recorded**, never inferred absent. Historical attendance remains visible after an assignment
is removed or an employee becomes inactive. People with multiple legacy records are flagged and each
record is retained separately. Counts describe people, not duplicate rows; recorded people may include
former or unassigned attendees outside the current assigned count.

Room duration adds separate visit intervals, excludes time away, and rounds to whole minutes after
combining the visits. Open visits count only through their last verified heartbeat. Room clocks are
UTC; historical manual clocks and durations are displayed as saved. Manual attendance has no invented
visit history. The review uses MeetingAttendance and MeetingAttendanceInterval as its attendance
source, independently of old attendance fields on MeetingParticipant. The existing summary endpoint
now resolves Present/Absent/Late/Excused through the status master names instead of fixed IDs.

No schema migration or application dependency was added. Rebuild/restart the API in Visual Studio to
load the new endpoint, then refresh Angular. Local API activation has since been completed.

Validation: 139 Angular tests pass, 192 API/PostgreSQL/SignalR tests pass with one conditional setup
test skipped, and the Chrome attendance workflow passes against a disposable database. It covers
roster/personal access, repeated visits, filters/search, mobile overflow, permission removal and no
device capture. The production build passes; attendance is a separate lazy-loaded module. All test
records stay in temporary databases that are removed afterwards.

~~~powershell
npm.cmd test -- --watch=false
npm.cmd run test:api
npm.cmd run test:attendance
npm.cmd run build
~~~

`test:attendance` requires Angular on port 4200. Browser evidence and screenshots are in
`.angular/cache/attendance-browser-evidence.json`, `attendance-review-desktop.png`,
`attendance-review-mobile.png` and `attendance-personal.png`. The WebRTC learning guide now explains
how to review the saved visits after ending a call; Word/HTML/PDF copies were regenerated.

Agenda planning, minutes/decisions, action items and in-app invitations have since been completed;
see the latest feature entries above. Automatic reminders and agenda discussion progress are also available.
Reviewed attendance outcomes are also available. Wider exports remain pending. Public TURN deployment remains
deferred until a server/domain is available; the local TURN tests and deployment runbook remain ready.

## Five-feature development batch - 25 November 2026

The five approved areas are implemented locally: meeting document exports, screen sharing/device selection/live chat, planner Insights, email delivery, and restricted external guests. The illustrated help manual now covers them in chapters 44-49. Existing accounts and demo meetings are preserved.

### User entry points

| Feature | Entry point |
| --- | --- |
| Summary/minutes HTML, action CSV, print/save PDF | Meeting details -> Reports & downloads |
| Screen sharing, input devices, live chat | Join an active meeting room |
| Attendance coverage, overdue actions, minutes queue | Workspace -> Insights (planner roles) |
| Email status, preview and failed-delivery retry | Meeting details -> Email delivery |
| Create/replace/revoke guest links and review guest visits | Meeting details -> External guests |
| Restricted guest lobby and call | Private single-use invitation link |

### Additive database update and local operation

Run `npm.cmd run db:update` before starting this API version. Migrations `007-email-outbox.sql` and `008-external-guests.sql` add outbox and guest tables. No employee, meeting, attendance or account rows are reset. Outbox triggers enqueue only new notifications; historical inbox entries are not backfilled.

Development defaults to **Pickup** email mode; Production defaults to **Disabled**. Pickup captures RFC email files in the API content root's private `.local/mail/<delivery-id>/` directory. Keep this directory and captured guest links out of source control and public static hosting. Pending jobs are processed while the API runs. The local deployment explicitly uses Pickup; no external messages are sent during verification.

Configure these settings on the API through environment variables or a secret store:

| Setting | Example / purpose |
| --- | --- |
| Email__Mode | Disabled, Pickup or Smtp |
| Email__AppUrl | Full app base URL, including /CorporateSafetyMeeting.Web/ and trailing slash |
| Email__PickupDirectory | Optional absolute directory for local captures |
| Email__FromAddress | Verified sender address for SMTP |
| Email__Host / Email__Port | Provider hostname and STARTTLS port (default 587) |
| Email__EnableSsl | true for remote SMTP |
| Email__Username / Email__Password | Provider credentials, supplied privately |

Remote SMTP requires STARTTLS. This implementation uses .NET SmtpClient with credentials; it does not support implicit TLS on port 465 or provider-specific OAuth. Choose a compatible relay, or add an appropriate provider adapter when deploying. [.NET STARTTLS documentation](https://learn.microsoft.com/dotnet/api/system.net.mail.smtpclient.enablessl).

The worker checks about every five seconds, locks jobs using PostgreSQL SKIP LOCKED, revalidates recipients and sends separately to each recipient. It attempts a failed job at most three times before requiring a planner retry. SMTP acceptance is not confirmation of inbox delivery. There is a crash window after SMTP accepts a message but before the database commits; retry can duplicate a message. A stable Message-ID helps diagnosis but does not guarantee deduplication by providers.

Guest link tokens are random 256-bit values, hashed in GuestInvitation and protected using ASP.NET Data Protection while queued for email. Retain a private persistent Data Protection key ring for a deployed single API instance. Email captures and authorized message previews intentionally contain the invitation link. Protect/retain them accordingly. Guest email currently sends invitations; organizers should replace an invitation when guests need a fresh link after schedule changes.

### Guest access and room behavior

The guest entry route is `/CorporateSafetyMeeting.Web/guest#<token>`. The fragment is removed immediately and exchanged only after the guest chooses Open my invitation. The exchange is CSRF protected, rate limited and single-use, then creates an HttpOnly guest cookie. Link lifetime is 1-168 hours; sessions last at most eight hours within the invitation expiry. Closing a private browser or explicitly ending its session can require a replacement invitation. Names are organizer supplied; the link proves possession, not email ownership.

Guest sessions use `/api/guest-access` and `/guestHub`. Employee sessions continue using `/callHub`. Both hubs share the same room/media implementation. A guest is authorized only for its invited occurrence, cannot read general workspace APIs or control lifecycle, and gets no Employee/AppAccount row. Replacement and revocation invalidate old sessions. Calls check permissions for messages/signals and maintenance removes invalid presence; browser media shuts down on removal.

GuestRoomVisit retains guest attendance separately. It does not invent employee records, alter reviewed employee attendance, or include guests in employee attendance CSVs and Insights coverage. Default media capacity remains four, shared by employees and guests; configurable from two to six. A full room still supports attendance/chat. One API instance remains the supported deployment model.

Screen sharing replaces the camera track and stops camera capture. The browser chooser requires a fresh user gesture for each share; computer/tab audio is not included. Stopping share leaves the camera off. Changing input devices preserves mute state; choosing an off device does not start capture. [Screen Capture specification](https://www.w3.org/TR/screen-capture/), [WebRTC replaceTrack specification](https://www.w3.org/TR/2023/REC-webrtc-20230306/).

Chat is in-memory text only: latest 100 messages while the room is occupied, maximum 2,000 characters and 20 messages per minute per identity. It clears when the last connection leaves or the server restarts. Store formal decisions in minutes.

For a deployed app, proxy **/api, /callHub and /guestHub**, including WebSocket upgrades and query-string transport requests. Set allowed origins, HTTPS, secure cookies, forwarded headers, email AppUrl and TURN configuration for the chosen hostname. Localhost guest links are for same-computer testing, not remote sharing.

### Verification commands

```powershell
npm.cmd test -- --watch=false
npm.cmd run test:api
npm.cmd run test:proxy
npm.cmd run test:meeting-report
npm.cmd run test:insights
npm.cmd run test:email
npm.cmd run test:guests
npm.cmd run test:webrtc
npm.cmd run build
npm.cmd run docs:manual
npm.cmd run docs:webrtc
```

API/browser fixtures use uniquely named disposable PostgreSQL databases. Guest browser verification uses a temporary Angular server with the real proxy rules and native WebSockets, synthetic camera/microphone/screen capture and real peer connections. It verifies received audio energy, decoded video, chat, screen sharing, mobile layout, link replacement/revocation and retained visits. SMTP verification uses a loopback test server; no external email is sent.

Remaining deployment work is public hosting/domain/HTTPS, a real TURN service and cross-network/device checks, a compatible email provider, production secret/key management, backups/restore and monitoring. Recording, large-room SFU, multi-instance coordination, multi-stage approvals and incident-system integration remain later scope.

## Facility Chat — 25 November 2026

A persistent workplace chat module now complements the meeting room's temporary chat. Open **Chat** to converse and **Facilities & chat** (Administrator) to configure it. Normal employee accounts are used; no rtc accounts or active meeting are needed.

### Configuration and behavior

- `FacilityType` and self-parenting `Facility` support configurable labels, arbitrary hierarchy depth, unique codes, archive/restore and optimistic versions. A structure version prevents applying stale move/mapping/assignment reviews. No fixed Company/Unit/Plant/Area/Department columns or enum control authorization.
- Employees may have primary and additional facility assignments. Ended assignments remain historical; existing Employees.Plant/Department text is preserved. Reviewed mapping uses exact department name plus an ancestor matching Plant, requires one candidate and rechecks employee xmin and structure version.
- Chat roles hold configurable permissions and moderation rank. Channels supply a member role to assigned people at their facility, optionally descendants. Scoped employee grants can add rights at a facility and its descendants, with optional expiry. Application account roles and meeting participant roles retain their existing meaning.
- Discussion and announcement channels support persisted text, one-level replies/threads, eligible-member mentions, in-app notices, private image attachments, four reactions, up to ten pins, search, backward pagination and explicit unread markers.
- Announcements require publish permission and a reviewed current audience. Notify everyone separately requires mentionAll. Optional acknowledgements have a recipient snapshot and a distinct button; reading is not acknowledgement. Sender is excluded from receipt targets. Membership changes invalidate a prepared audience token.
- Optional two-person private chat requires both participants to retain read/directMessage in its source facility channel. Only participants can read it. A reported private message's text is visible to source-channel moderators, without exposing the rest of the conversation.
- ReadOnly/Suspended restrictions override ordinary and inherited grants. Administrators may apply channel, facility/subtree or global restrictions; other moderators may restrict only lower-ranked people in a channel they moderate. Reasons, expiry, removal and audit history are retained. Self/owner restriction is blocked.
- Author edit/delete window defaults to 15 minutes. Acknowledgement announcements cannot be edited. Removed text is retained as a moderator revision, with image access revoked. No automatic permanent deletion/retention policy is enabled.

### Implementation

Additive migrations: `009-facilities.sql`, `010-facility-chat.sql`. Apply with `npm run db:update` before running the updated API. Existing employee/account/meeting data is not reset.

API: `/api/facilities` for administrator structure, assignments, mapping, roles/grants and audit; `/api/facility-chat` for channels/messages, notices, image upload/download, audience preview, reads, acknowledgements, private conversations, restrictions and moderation.

`FacilityDbContext` uses the existing PostgreSQL connection. Facility and chat writes share an advisory transaction lock with employee lifecycle writes and revalidate the current session. The API checks current policy on every content operation. A server-side unique sender/client GUID makes send retries idempotent; the client retains that GUID for an uncertain retry. Plain text is rendered through Angular interpolation.

The `/facilityChatHub` SignalR endpoint sends only change identifiers and access-change notifications. Message content is loaded through authorized HTTP endpoints. A worker rechecks connected sessions and current rights every two seconds; the client also refreshes every 15 seconds and after reconnect. The database outbox recovers pending events after restart. No WebRTC media transport is used for facility chat. Guests cannot access it.

Images are validated by decoding (not by extension), limited to still PNG/JPEG/WebP, 20 megapixels and 10 MB, then oriented, scaled to at most 2048 pixels per edge, stripped of source metadata and encoded as WebP. They are stored outside wwwroot and every download checks channel access. Per-person defaults: 20 pending images and 50 MB of processed images per day. Unsent uploads expire after 24 hours and are cleaned hourly. A process crash between file creation and database commit can leave an unreferenced file for operational cleanup.

Configuration keys under `FacilityChat`: `StorageDirectory`, `EditMinutes`, `ImageMegabytes` (1–10), `DailyImageMegabytes` (10–500). The Windows development environment uses SkiaSharp 4.157.0; a Linux deployment must include the matching supported native assets and verify image decoding there. Back up PostgreSQL and the configured image directory together. Chat images have no public/static URL.

### Local demo and verification

The existing fictional employees are assigned using their reviewed Plant/Department pairs. The demo tree includes a Manufacturing unit with North/South Plant locations and their departments, plus Head Office. Department discussions are separate. Unit announcements include that unit's descendants; organization announcements include everyone with eligible membership. Asha manages North Plant, Ravi manages South Plant, both can publish unit announcements, and Jordan has a root administrator chat grant.

Use **daniel.host + priya.cohost** in separate browsers for the North Plant Safety discussion; **mira.employee** demonstrates the different Operations department. Existing usernames and passwords are unchanged.

Run:
```powershell
npm test -- --watch=false
npm run test:api
npm run test:facility-chat
npm run test:proxy
npm run test:webrtc:proxy
npm run build
npm run docs:manual
```

Business-write API/browser tests use disposable PostgreSQL databases. The browser chat workflow uses three independent Chrome profiles, the actual development proxy and native WebSockets. It checks structure creation, access preview, literal-text rendering, replies/images, acknowledgements, live role changes/suspension, persisted history and phone layout. See the illustrated help manual, chapters 50–56.

### Deliberate limits and follow-up work

Supported deployment remains one API instance and a small workplace. Policy snapshots currently load the facility/chat catalog and unread counts query per channel; add indexed membership projections, batched unread queries and a distributed event/backplane design before scaling substantially. Member pickers show the first 500 eligible employees; messages page by 50, notices and moderation reports by the latest 100. Currently permitted readers can access earlier channel history. Facility type combinations are flexible; rules restricting which types may parent other types are a possible later addition.

Workspace alerts, scanned PDF/Office attachments, private groups of up to 50 people and reviewed retention cleanup have since been added; see the later sections below. Closed-app push/email for chat, arbitrary file sharing, scheduled message cleanup, personal-data erasure, larger-scale private chat and multi-tenant organization isolation remain follow-up work. Images are validated/re-encoded, not malware-scanned. Browser refresh cannot recall text or files someone already saved. Recording, SFU and public TURN remain separate WebRTC follow-up work.

Design references: [SignalR groups and authorization](https://learn.microsoft.com/en-us/aspnet/core/signalr/groups?view=aspnetcore-8.0), [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [SkiaSharp package](https://www.nuget.org/packages/SkiaSharp/).

## Shared facilities — 25 November 2026

The facility tree now connects employee management, meeting planning, participant choices and reports.

- **Employees:** select a primary facility when adding/editing a person; filter the directory by a facility and its descendants. Changing the primary ends the previous primary by default, with an explicit option to keep it as an additional assignment. Other additional assignments and historical rows remain. Legacy Plant/Department text is preserved.
- **Meeting series:** select an optional facility. Newly created/generated occurrences save its ID, full path and ancestor IDs. Later changes to a series or hierarchy do not rewrite existing occurrence snapshots. Archived branches cannot receive new meetings.
- **Participants:** filter candidates by current primary/additional assignments, including descendants. Existing participant lists and meeting access rules remain explicit.
- **Facilities & chat → Meetings:** preview legacy series, review ambiguous department-name matches, choose each facility and explicitly opt into mapping existing unlinked occurrences. Stale previews reject the whole operation. Existing links are never overwritten.
- **Insights and exports:** filter by exact recorded facility, saved descendants, or unassigned meetings. All counts and queues retain their existing organizer scope. Meeting details, attendance reports, minutes/action reports, HTML summaries and CSV exports include the saved facility. CSV adds the two facility columns at the end.

An older meeting receives the current facility path when an administrator explicitly maps it; this does not reconstruct a historical hierarchy. Facility membership alone never grants meeting access or adds attendees. Employee facility changes can affect chat membership; scoped chat grants remain separate.

Apply additive API migration **011-meeting-facilities.sql** after 009 and 010. The standard `npm run db:update` includes it. Existing clients that omit new facility fields retain current links; changing links requires the returned facility version and, for series edits, the series version.

Local demo mapping was reviewed against seed descriptions, physical locations and organizer assignments: five Safety series map to North Plant / Safety, four Operations series map to South Plant / Operations. The retired **October audit review** remains unlinked because its Head Office location and Safety department do not establish one clear scope. Review it in Facilities & chat → Meetings when its intended scope is known. No employees, accounts, participants or attendance were removed or recreated.

Verification: **312 API tests passed, one setup-only case skipped; 257 Angular tests passed**. Browser workflow passed employee transfer, series creation, participant filtering, legacy mapping, Insights and 390px layout. Three-browser WebRTC regression passed. API build: zero warnings/errors. Production web initial bundle: **490.23 kB**, under the unchanged 500 kB budget.

```bash
npm run test:api
npm run test:facility-integration
npm run test:webrtc:proxy
npx ng test --watch=false
npm run build
npm run docs:manual
```

The [help manual](docs/Project_Help_Manual.pdf) now has **63 pages and 54 illustrations**, including facility integration chapters **57–61**, with matching editable Word and offline HTML versions. Private backup, reviewed mapping decisions and test/live evidence are under `.local-tools/facility-integration-2026-11-25/`.

## Facility Chat presence and typing — 25 November 2026

Chat now lists colleagues viewing the selected conversation and shows when someone is typing. Activity follows existing channel permissions, counts each employee once across tabs and clears on hide, channel changes, logout or expired connections. Only a typing signal is shared; draft text stays in the browser.

The implementation uses the existing Facility Chat SignalR hub and temporary in-memory leases. It does not create messages, read receipts or attendance records and requires no database migration. Activity supports one API instance. A ten-second heartbeat renews viewing for 35 seconds; typing expires after six seconds without a refresh.

Try **daniel.host** and **priya.cohost** in separate browsers under **Chat → Safety discussion**. Watch the viewer label, type a draft, clear it without sending, then open Mentions & notices in one browser. Existing demo passwords and data are unchanged.

Validation: 316 API tests passed (one setup-only skip), followed by 16 focused tests after the final consistent-policy-read fix; 263 Angular tests passed. Three-browser Chat and WebRTC regressions and the live two-browser activity check passed. API build has zero warnings/errors; the production web initial bundle remains 490.23 kB.

The [help manual](docs/Project_Help_Manual.pdf) contains **64 pages and 55 illustrations**, including the simple activity walkthrough in **chapter 62**. Editable Word and offline HTML are updated. Private source backup, logs and live evidence are in `.local-tools/chat-activity-2026-11-25/`.

## Workspace Chat notifications — 25 November 2026

Chat alerts now work on Overview and other workspace screens. The navigation badge counts eligible unread messages, and an alert opens its conversation. Opening an alert does not mark messages read or acknowledge an announcement.

Expand **Notification preferences** in a channel. **All messages**, **Mentions, replies & announcements** (default), and **Muted** are saved per account/channel. Private messages qualify by default. Muting preserves channel history, ordinary unread counts and acknowledgement tasks.

Sound and browser alerts are optional, off by default and scoped to the account/browser. Browser permission is requested only on opt-in; OS alerts use generic text. The application must remain open. These alerts do not deliver closed-app push or email. Background tab throttling can delay the ten-second polling interval. Shared browser storage/Web Locks coordinate duplicate alerts across tabs where supported.

The API exposes authorized `GET /api/facility-chat/notifications` and versioned `PUT /api/facility-chat/channels/{id}/notification-preference`. The summary omits message bodies and includes the employee identity so stale tabs cannot display a different account's results. Initial sign-in/recovery sets a quiet baseline. Preferences use additive migration `012-chat-notifications.sql`; run `npm.cmd run db:update` when setting up another local copy.

Validation: **320 API tests** passed (one setup-only skip), **271 Angular tests** passed, both Chat browser workflows passed, and the three-browser WebRTC regression passed. API build has zero warnings/errors; initial web bundle **494.54 kB** remains within the existing budget. Migration repeatability and unchanged business content hashes were checked. The live UI/endpoint check sent no messages and changed no preferences.

Commands:
```powershell
npm.cmd run test:chat-notifications
npm.cmd run test:chat-notifications:browser
```

See help-manual chapters **63–64** for screenshots, defaults and a simple walkthrough. Evidence and verified backup catalog: `.local-tools/chat-notifications-2026-11-25/`.

## Facility Chat documents — 25 November 2026

People with the channel's upload permission can share **PDF, DOCX, XLSX and PPTX**, up to **10 MB per file**, using **Add document**. The composer waits for the format check and malware scan, then shows **Scan passed**. Send attaches the file to a message; uploading alone does not share it. Messages allow three images/documents combined. Document cards show the name, size and a download button; images keep their existing previews.

Pending files are available only to the uploader for 24 hours. Sent-file downloads recheck the authenticated session and current channel permission, including suspension and message removal. SHA-256 and size checks reject files changed after scanning. Downloads use attachment disposition, `application/octet-stream`, no-store, no-sniff and a sandbox policy. Removing a message prevents future application downloads but cannot recall copies already saved elsewhere.

Apply additive API migration **013-chat-documents.sql** after the preceding migrations; `npm.cmd run db:update` includes it. Existing image metadata receives compatible defaults. Files stay in the existing private Facility Chat storage root. The API exposes multipart `POST /api/facility-chat/channels/{id}/documents` and authenticated `GET /api/facility-chat/documents/{id}`. Writes retain the existing session/CSRF and role checks.

### Scanner setup and limits

- Windows defaults to **Microsoft Defender**, discovering the installed `MpCmdRun.exe`. The local implementation was tested with the actual installed scanner. The scan is a custom file scan with no remediation, and only exit code zero is accepted. This does not disable Defender or real-time protection. An absolute `FacilityChat__DefenderPath` may override discovery. See [Microsoft's command-line reference](https://learn.microsoft.com/en-us/defender-endpoint/command-line-arguments-microsoft-defender-antivirus).
- Other operating systems default to **ClamAv**. Install and maintain a local `clamd` service separately; set `FacilityChat__DocumentScanner=ClamAv`, `FacilityChat__ClamAvHost=127.0.0.1` and `FacilityChat__ClamAvPort=3310` as needed. Only loopback IP addresses are accepted. Configure its stream limit to accept 10 MB files. The adapter uses the [ClamAV INSTREAM protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html). Its success/rejection/error/timeout behavior is covered with a controlled protocol server; a real ClamAV deployment has not been tested here.
- Scanner errors, timeouts, unavailable services and rejected files do not produce a shareable attachment. There is no scan-bypass option. `FacilityChat__ScanTimeoutSeconds` defaults to 45, bounded to 2–60 seconds. Two documents can be checked concurrently per API process; excess requests receive a retry message.
- The default document allowance is **50 MB per employee over the preceding 24 hours**, configurable through `FacilityChat__DailyDocumentMegabytes` (10–500). A person may have at most 20 pending attachments across images/documents. Existing hourly cleanup expires unsent uploads and removes recognized, unreferenced document/staging files older than 24 hours.
- PDF validation checks the header/end marker; it is not a PDF sanitizer. Office ZIP validation checks the expected document part/type, limits entries and expanded bytes, and rejects traversal paths, duplicate names, macros, embedded objects and unsupported external relationships. DTD processing is disabled for XML parsed during validation. Password-protected/encrypted Office files cannot pass this validation. Scanning reduces risk but cannot guarantee detection of every threat. Keep the scanner and its definitions maintained. Existing images remain validated/re-encoded, without a malware-scan claim.

### Verification and walkthrough

```powershell
npm.cmd run test:chat-documents
npm.cmd run test:chat-documents:scanner
npm.cmd run test:chat-documents:browser
```

The document browser workflow uses two independent accounts, the real file picker, actual Microsoft Defender scanning, native downloads checked byte-for-byte, permission/removal checks and a 390px layout. Business-write tests use disposable databases. The [68-page illustrated manual](docs/Project_Help_Manual.pdf), with matching Word/HTML versions, explains uploading and downloading in **chapters 65–66**. Test logs, backup and deployment evidence are under `.local-tools/chat-documents-2026-11-25/`.

Validation: **324 API tests passed** (one setup-only skip), **274 Angular tests passed**, and document, existing Chat and WebRTC browser workflows passed. API build has zero warnings/errors; the production web build passes all existing budgets at **498.27 kB** initially. Migration repeatability and unchanged business content hashes were checked. The updated API is running locally, and the live desktop/mobile smoke passed without creating messages or uploads.

## Private Chat groups — 26 November 2026

Open **Chat → Private groups → New group**, name the group, select its source facility conversation and choose colleagues. Creating a group requires the source role's existing **Send messages** (`send`) and **Use private chat** (`directMessage`) permissions. Eligible members need private-chat access in that same source. Creating and adding people require explicit acknowledgement that new members can read earlier group messages and shared files.

Membership is stored explicitly; facility assignments or administrator status do not automatically grant group readership. Each read, write, upload, download, notification and activity update checks current membership plus source permissions. Source suspension, account disablement and facility/channel archival revoke access. Read-only restrictions retain reading but prevent sending and management. Removing someone retains the membership/audit record and prevents further application access; previously saved copies cannot be recalled.

| Group role | Membership controls |
| --- | --- |
| Owner | Rename, add/remove people, promote/demote managers, transfer ownership, archive/restore |
| Manager | Rename, add people as ordinary members, remove ordinary members, leave |
| Member | Participate according to source permissions and leave |

Roles never grant additional source permissions. Only owners/managers can retain any moderation/pin rights they already hold in the source; ordinary group members cannot moderate the group. A source moderator outside the group cannot read its messages or its reported-message content. Existing reported direct-message moderation behavior is unchanged.

Each group has one owner, enforced by a unique database index and locked transfers. The former owner becomes a manager and may then leave. All group changes check the displayed version, commit membership/version/audit/event changes together and refresh connected clients. Owners cannot leave without transferring ownership. If an owner loses eligibility, there is no automatic takeover: an administrator must review restoring that person's account/facility access, or the team can create a new group.

Archive hides the conversation and denies message/file access while preserving its content. Eligible members can still see its membership metadata in **Private groups**; only the eligible owner can restore it. Creation, transfer and restoration enforce **20 active groups per owner**. Groups allow **50 members** and candidate results show the first **500** eligible people. Private-group notifications include every unread message by default, unless muted. New/re-added members can read the complete retained group history.

Apply additive migration **014-chat-groups.sql**, included by `npm.cmd run db:update`, before starting the new API. It extends channel-kind constraints and adds `FacilityChatGroupMember`; it does not rewrite existing account, facility-role, channel or message data. No new package dependency was added.

Deploy this API together with migration 014. Once groups exist, an earlier API cannot be used as a rollback target because it lacks explicit group-membership authorization. Recovery must retain the group-aware API or restore a matched application/database backup from before groups were created.

Endpoints:

- `GET /api/facility-chat/groups`: the caller's eligible groups, including archived metadata.
- `GET /api/facility-chat/groups/candidates/{sourceId}`: currently eligible source colleagues.
- `GET /api/facility-chat/groups/{id}`: current membership, version and management capability.
- `POST /api/facility-chat/groups`: `{sourceChannelId, name, employeeIds, shareHistoryConfirmed}`.
- `POST /api/facility-chat/groups/{id}/change`: `{version, action, ...}`; actions are `rename`, `add`, `remove`, `role`, `transfer`, `leave`, `archive`, `restore`. Adding needs `employeeId` and `shareHistoryConfirmed`; role changes need `employeeId` and `role` (`Manager`/`Member`); transfers/removals need `employeeId`.

```powershell
npm.cmd run test:chat-groups
npm.cmd run test:chat-groups:browser
```

The two-browser workflow covers history consent, creation, messaging, adding/removing members, manager roles, immediate access loss, archive/restore, transfer/leave and 390px layout. API tests additionally cover stale and concurrent changes, ownership uniqueness, CSRF, source boundaries, private document downloads, notifications, SignalR revocation, and reported-message privacy. Business-write tests use disposable databases. Help-manual chapters **67–68** show the workflow, with updated PDF, Word and offline HTML editions. Evidence is in `.local-tools/chat-groups-2026-11-26/`.

Validation: **329 API tests passed** (one setup-only skip), with five focused group tests also passing the forced-audit rollback case; **281 Angular tests passed**. Group, existing Chat and WebRTC browser workflows passed. API build has zero warnings/errors; the production web build passes unchanged budgets at **498.27 kB** initially. Migration repeatability and unchanged business hashes were verified. API and Angular are running locally; the live draft-only check passed without creating groups or messages.

## Reviewed Chat retention — 26 November 2026

Administrators can open **Facilities → Retention**, choose a facility discussion or announcement conversation and configure a minimum age of **1–3650 days**. All policies start **off**, with 365 days shown as the draft default. Saving a policy never removes messages. Each cleanup requires a dated preview, a checkbox, the exact phrase **REMOVE CONTENT**, and a reason. No scheduled message cleanup runs in the background.

The optional private scope includes direct chats and groups whose source is the selected conversation, including archived conversations. It does not include other facility conversations. Administrators see aggregate counts only: the retention screen does not expose private message bodies, authors, group names or attachment filenames. The preview excludes pinned messages, every reported message (including resolved reports), and acknowledgement-required announcements. Recent messages and meeting records remain outside cleanup.

Each preview selects at most the **oldest 500 eligible messages**, using their original creation dates and a fixed UTC cutoff. It expires after ten minutes. A protected token binds the preview to the administrator, source, policy/access versions and selected content. Policy changes, access changes or changes to the selected content require another preview. Repeating an already committed request returns its original receipt; it never consumes a second batch. Review another preview for remaining messages.

Cleanup atomically clears message text and mentions, removes stored revisions, reactions, notices and attachment links, records an audit event and queues physical attachment removal. Message IDs, authors, dates and reply links remain as **Removed by retention policy** placeholders. Already hidden messages can have their retained content cleaned. Protected messages, administration/moderation audit records, backups and previously saved copies remain; this feature is not complete personal-data erasure.

Files are removed only after the database transaction commits. A durable queue retries storage failures; **Refresh status** and **Retry pending files** show and retry outstanding work. Queue processing runs every 30 seconds, handles up to 100 jobs per pass and waits at least a minute between failed automatic attempts. A queued file that still has attachment metadata is preserved. Expired unsent uploads now use the same queue. Turning a policy off blocks future cleanup but does not reverse committed runs or cancel their file-removal jobs. Cleanup history shows the latest 20 runs for a source.

Apply additive API migration **015-chat-retention.sql** after migrations 001–014; `npm.cmd run db:update` includes it. It adds nullable `FacilityChatMessage.PurgedOn` plus policy, run and file-deletion tables. It does not enable a policy or remove content. Deploy the matching API and retain its private data-protection keys so an outstanding preview can be retried after a restart. Recovery after cleanup needs a consistent database/private-attachment backup; restoring database rows alone cannot recover deleted file bytes. Existing private-group authorization also requires a group-aware API.

All endpoints require an authenticated Administrator. Writes retain CSRF validation:

- `GET /api/facility-chat/retention`: source policies and workspace file-removal counts.
- `PUT /api/facility-chat/retention/{sourceId}/policy`: `{version, enabled, days, includePrivate, reason}`.
- `POST /api/facility-chat/retention/{sourceId}/preview`: read-only dated preview.
- `POST /api/facility-chat/retention/{sourceId}/apply`: `{token, confirmed, confirmation, reason}`.
- `GET /api/facility-chat/retention/{sourceId}/history`: recent cleanup receipts.
- `POST /api/facility-chat/retention/files/retry`: retry committed file-removal jobs.

```powershell
npm.cmd run test:chat-retention
npm.cmd run test:chat-retention:browser
```

The six focused API tests cover authorization, CSRF, default-off behavior, private scope, protected content, stale/tampered previews, rollback, idempotency, a 501-message split, stored-file removal and retries. The two-browser test verifies the administrative workflow, live placeholders, history and mobile layout against a disposable database. See help-manual **chapters 69–70**, available in PDF, editable Word and offline HTML. Logs and rollout evidence are under `.local-tools/chat-retention-2026-11-26/`; current verification totals are in [Development Progress](docs/Development_Progress.md).
