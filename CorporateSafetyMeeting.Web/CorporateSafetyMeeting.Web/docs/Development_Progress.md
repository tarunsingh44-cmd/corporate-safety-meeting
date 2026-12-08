# Hand-over documents for management — 4 December 2026

- **SafetyMeet User Manual** (`docs/SafetyMeet_User_Manual.pdf`, `.docx`, `.html`; 13 chapters, 34 current screenshots, ~40 pages): getting started, planning, preparing, joining, running and following up meetings, incidents, chat, insights, administration, troubleshooting and glossary. Screenshots come from the live LAN app with the fictional demo data (read-only: pages opened and forms filled, nothing saved) and, for live calls, roll call, chat and incidents, from the automated browser walkthroughs on a disposable test database. They are in `docs/user-manual-assets`.
- **SafetyMeet Technical Documentation** (`docs/SafetyMeet_Technical_Documentation.pdf`, `.docx`, `.html`; 15 chapters, ~22 pages): technology stack, architecture and deployment, front end, Web API and request pipeline, SignalR hubs, WebRTC call set-up, TURN credentials and capacity, main workflows, data model and database updates, background workers, security, quality assurance, operations, limits and roadmap. Five diagrams are drawn by `scripts/build-technical-diagrams.mjs` into `docs/technical-assets`.
- Both are built from Markdown by `scripts/build-document.mjs` (HTML, PDF with bookmarks and page numbers, and an editable Word file with a table of contents), with `npm run docs:user-manual` and `npm run docs:technical`. The older `Project_Help_Manual` remains as the detailed beginner guide; its screenshots predate the December changes.

---

# Simpler navigation and a clearer meeting flow — 3 December 2026

Front-end only; no API or database change, and every page, route and feature is unchanged.

- **Shorter menu.** A green **Plan a meeting** button at the top for planners; Workspace (Overview, Inbox, My action items, Chat, Incidents), Meetings (**Meeting setup**, Insights) and Administration. The four setup pages (series, schedules, recurrence, participants) share the single "Meeting setup" entry, which fits the whole administrator menu on a laptop screen (Employees, accounts and facilities were previously below the fold).
- **Meeting setup steps.** A shared numbered step bar (1 Series, 2 Dates & place, 3 Repeat & create, 4 People) on those pages, reminding that Plan a meeting does all four at once. The header shows "Meeting setup / page".
- **Overview.** View tabs with counts replace the seven tiles; the date range folds away behind **Dates**; a role-aware **How SafetyMeet works** guide (Plan → Invite → Meet → Follow up for planners; Get invited → Join → Follow up → Stay safe for employees) can be hidden and brought back. Meeting rows are more compact.
- **Meeting details.** The six workspace cards and scattered report/guest/email links are grouped into **1 Prepare, 2 Meet, 3 Follow up**, with the meeting's current step highlighted and marked Now.
- **Visual polish.** Softer surfaces and shadows, rounder controls, a visible focus ring on fields, and inline table action buttons.

Verification: 330 Angular unit tests (new: guide and date toggle); production build 428 kB initial, no warnings; browser walkthroughs for recurrence/participants/lifecycle/accounts, Overview, planner, My action items, roll call and both incident flows pass.

---

# Ready to grow beyond a pilot — 3 December 2026

Section 3 of the 3 December review. Migration **020-incident-follow-up.sql** (additive, repeatable) adds incident facility, status, outcome, version and history.

- **Overview pages on the server.** `GET api/MeetingOccurrence/overview` returns one page (20 by default) with counts per view: Today, Next 7 days, Upcoming (default), In progress, Overdue, Past and All, plus status, search (literal, case-insensitive) and From/To date filters. The featured meeting is chosen on the server. The page groups meetings under date headings and has Previous/Next. The browser sends its own date as "today" (ignored if more than a day from the server's date).
- **No company-wide queue for saves.** `Common/WriteLocks.cs` replaces the single exclusive lock. Ordinary saves take the employee and facility locks in shared mode and run side by side (same-record conflicts are still settled by row locks and versions). Creating, editing, archiving or restoring employees and changing accounts take the employee lock exclusively; changing the facility structure or meeting-facility mapping takes the facility lock exclusively. Chat writes are serialized only among themselves by a separate chat lock. Lock order is documented: employees, facilities, chat, then rows.
- **The database can be built from source, and updates are recorded.** `Database/000-baseline.sql` (the original 24-table schema, verified: baseline + 001–019 reproduces the live schema exactly) and `000-reference-data.sql` (starter lookup values). `scripts/db-migrate.mjs` records every update in `"SchemaMigration"` with a checksum; `npm run db:update` applies only missing or changed updates, `db:create` builds a new database, `db:status` lists what is recorded. The update files are embedded in the API, which refuses to start when the database lacks one (`Database:SkipSchemaCheck` for emergencies). The contract tests now build their database from these files instead of copying the live schema.
- **Incident follow-up.** Organizers see and manage only reports of their own facilities and everything below them (administrators: all; everyone: reports they filed, recorded or are named in). Reports move Open → Under review → Closed; closing requires the outcome, reopening a closed report requires a reason. The reporter may correct a report while it is Open; managers until it is closed; edits carry a version, and every change is kept in `IncidentHistory` (shown under Details). Review meetings are created at the incident's facility and move an Open report to Under review. The people list no longer shows departments to employees.
- **One way to declare meeting access.** `[MeetingScope(...)]` on controllers/actions and the `ISeriesScopedRequest` / `IOccurrenceScopedRequest` interfaces on request bodies replace the filter's switch on controller and action names. The legacy direct-table attendance endpoints and the accounts controller now state `Authorize(Policy = "Administrator")` explicitly. The obsolete `Microsoft.AspNetCore.SignalR 1.2.11` package reference is removed (SignalR comes with ASP.NET Core 8).
- **Front-end clean-up.** Page titles come from route `title` data (also in the browser tab: "Incidents · SafetyMeet") instead of a 23-branch expression; `core/api-error.ts` replaces three copies of the error-message helper; five pages that printed raw "… UTC" times use the shared local-time formatter.

Verification: full API contract suite 393 tests (392 pass, 1 intentional skip), including new overview, write-lock (a second database session holds the lock), schema, incident follow-up tests; 328 Angular unit tests; browser walkthroughs for the Overview, incident follow-up, the original incident-to-meeting flow and `npm run test:browser` (whose participant, lifecycle and accounts steps were brought up to date with the section 1–2 screens and no longer race page reloads). Production build 423 kB initial, no warnings. Rolled out after a backup (`.local-tools/section3-2026-12-03/before-020-and-section3.backup`): `db:update` recorded the baseline and updates 001–020 on the live database, records unchanged, app login granted on the new tables; read-only live checks as administrator, organizer and employee passed.

---

# Time-savers for organizers and employees — 3 December 2026

Section 2 of the 3 December review. Migrations **018-series-participants.sql** and **019-work-notices.sql** (additive, repeatable) add a default participant list per meeting series and personal work notices.

- **Plan a meeting (one page).** /plan-meeting creates the series, schedule, optional repeat rule, all meetings and their participants in one transaction (any failure saves nothing). The code prefix comes from the title initials unless given. The chosen people become the series default list. Invitations stay a separate step, linked from the result.
- **Many participants at once.** The Participants page adds people with a searchable, facility-filtered multi-select, can copy everyone from another meeting, and can add them to this meeting only or to every upcoming meeting in the series. People removed earlier are restored with their original record. The series default list is shown there; new meetings, including ones the rolling year adds later, start with it. Taking someone off the list never removes them from existing meetings.
- **My action items.** /my-actions lists everything assigned to the signed-in employee across meetings (To do / Done, overdue first) with Start and Complete. Updates are created, in the app and by email through the existing outbox, when an action is assigned to someone else, when an open action passes its due date (in the meeting zone; once per due date; Meetings:OverdueNotices), and when minutes are approved (everyone on the meeting except the approver).
- **Pages update by themselves.** Menu badges for open action items (amber when any is overdue) and unread Inbox messages refresh every minute and on navigation. The meeting-room lobby checks every 10 seconds and enables Join as soon as the host starts. Meeting details checks every 20 seconds while upcoming or in progress. The Inbox adds new messages on top.
- **Roll call.** On the Attendance page, hosts and the organizer can take attendance for everyone during a meeting (Present/Late timed from now and closed when the meeting ends; Absent/Excused without times; people in the online room are skipped). Someone marked present can still join online. After the meeting, the organizer can review everyone at once with one reason (all or nothing).
- **No more blank pages after saving.** Agenda, actions, minutes, attendance, details, participants, recurrence, series, schedules and Overview keep their content while reloading; a failed reload still clears it.
- **Start and join.** One click on meeting details starts the meeting and opens the room, which joins automatically. "Start without joining" keeps the old path.
- **Restore.** Meeting series and schedules have "Show deactivated" and Restore. A schedule needs its series active first and must still suit the series mode.
- **Schedule form follows the meeting mode** (online attendance set automatically, location required for physical and hybrid), and the time zone is a picker.
- **Access message.** Opening a page your role cannot use shows why on the Overview page you are taken to.
- The four planning pages now load on demand; the start-up bundle fell from 499 kB to 421 kB.

Verification: full API contract suite (new planner, my-work, roll-call, restore and overdue-notice tests) and all Angular unit tests pass; browser walkthroughs for planning, My action items and roll call pass with no console errors; production build without warnings.

---

# Reliability and security fixes — 3 December 2026

Section 1 of the 3 December review. Migration **017-occurrence-timezone.sql** (additive, repeatable) adds a time zone to every meeting. Existing meetings were filled from their latest invitation, else their schedule, else Asia/Kolkata.

- **Meetings follow the clock.** Start is allowed from 30 minutes before the scheduled start until 2 hours after the scheduled end, in the meeting's own zone. Meetings never started by then show as **Overdue** (Overview tile/filter/badge; meeting page offers Reschedule or Cancel). The Overview's main card shows the next upcoming meeting. A background job ends meetings still in progress 4 hours after their scheduled end when nobody is in the room, with an audit note. Settings: Meetings:EnforceStartWindow, Meetings:AutoEndAfterHours, Meetings:ClockPollSeconds.
- **Recurring meetings.** Never-ending series keep a rolling year of meetings from today, topped up daily (Meetings:ExtendRecurringSeries). Generation skips dates that have already passed (Meetings:SkipPastOccurrences). Changing a schedule's time, location or zone moves upcoming unstarted meetings that still follow it, with the usual reschedule audit entry and change notice; individually rescheduled, started or cancelled meetings are untouched.
- **Time zones.** Invitations, reminders and emails use the meeting's stored zone; the Invitations page shows it read-only. Invitation, inbox and action-item times display in the viewer's local time with the zone named.
- **Sign-in protection.** Five wrong passwords block that device (client IP) for 15 minutes instead of locking the account for everyone; an account-wide limit of 50 remains. Sign-in rate limits are per device. The Angular proxy forwards the client IP (xfwd), trusted from loopback only.
- **Database credentials.** The password is no longer in appsettings.json. The API connects as **safetymeet_app** (read/write data only; schema changes refused); the owner connection is kept for migrations and tests. Both live in .NET user-secrets (run node scripts/setup-db-role.mjs); other environments use ConnectionStrings__DefaultConnection. The full API suite now runs as this restricted login.
- **Data-protection keys** persist in %LOCALAPPDATA%/SafetyMeet/DataProtection-Keys (DPAPI-encrypted; DataProtection:KeysDirectory overrides), so restarts no longer sign people out once hosted as a service.
- **Meeting room:** End meeting now shows the server's refusal instead of silently closing.

Verification: full API contract suite (including new clock, sign-in, restart and incident tests) and all Angular unit tests pass; production build under the 500 kB budget.

---

# Local network hosting — 27 November 2026

Configured HTTPS development access at **https://192.168.1.85:8443/CorporateSafetyMeeting.Web/**. The web server binds to the Ethernet address; API ports 7003/5139 remain on loopback and database configuration is unchanged. All three hubs use the existing same-origin proxy, the API allows the precise LAN origin, and new guest/email links use the LAN address. Email remains in Pickup mode.

- Added restart/stop scripts and a private server certificate, with a public-certificate ZIP for another Windows computer. The private key remains in the host's restricted local-tools directory.
- Installed certificate trust for the host user. The recipient package verifies the supplied certificate identifier and installs only the public server certificate.
- Windows elevated firewall setup reported success for TCP 8443, local-subnet clients, the Private profile, the host Ethernet address and the Node executable.
- API build passed with zero warnings/errors. Host-IP browser checks passed with certificate-error bypass disabled: sign-in/out, Chat, meeting/Chat WebSocket handshakes, guest-route authentication and secure camera/microphone acquisition using synthetic devices. Business counts matched before and after.
- The server runs in the background. It needs manual restart after Windows restarts, and the host must stay awake. Public hosting/TURN and a real two-computer media test are still outstanding.

Instructions: [Local network setup](../deployment/lan/README.md). Private runtime files, logs, process metadata, verification and the recipient ZIP: **.local-tools/lan-host/**. No application feature code, schema migration or business-data reset was required.

---

## Reviewed Chat retention and cleanup — 26 November 2026

Implemented and running locally. Administrators can open **Facilities → Retention** to configure, preview and explicitly confirm removal of older Chat content. **All live policies remain off. No live cleanup was applied.**

## Delivered

- A policy for each facility discussion/announcement conversation, with a minimum age of **1–3650 days**. Saving a policy does not remove messages; no scheduled message cleanup runs.
- Optional inclusion of private direct chats and groups created from that source, including archived conversations. Other facility conversations remain outside the scope. Previews expose aggregate counts, never private message text, authors, group names or filenames.
- Protection for pinned messages, all reported messages (including resolved reports) and acknowledgement-required announcements. Recent content and meeting records remain untouched.
- Fixed-cutoff previews covering the oldest **500 eligible messages**, valid for ten minutes. Actor/source/policy/access/content checks reject changed or tampered previews. Applying requires a checkbox, **REMOVE CONTENT** and a reason. Repeating a completed request returns its original receipt without deleting another batch.
- Atomic content cleanup, retained reply placeholders, audit records and realtime refresh. Text, mentions, stored revisions, reactions, notices and attachment links are removed; message IDs, authors, dates and reply links remain. This is content retention management, not complete personal-data erasure.
- Durable file removal after database commit, automatic retries and administrator status/retry controls. Files still referenced by attachment metadata are preserved. Expired unsent uploads use the same queue. A transaction failure cannot delete retained file bytes.
- Recent cleanup receipts and a responsive administrator screen. Protected content, audit history, backups and copies already saved elsewhere are retained.

## Verification

- Full API/PostgreSQL/SignalR suite: **335 passed, zero failed, one setup-only case skipped**. Six focused retention tests also passed, covering protection/private scope, preview changes, forced rollback, file-removal failures/retries and a 501-message split.
- Angular suite: **287 passed across 31 files**, including stale/late responses, confirmation and access-loss behavior.
- Two-browser retention workflow passed policy setup, aggregate preview, confirmation, live placeholders, protected/recent/private content preservation, receipts, file status and 390px layout. All cleanup tests used disposable databases.
- Existing Chat browser regression passed messaging, replies/images, presence, typing, acknowledgements, permissions and mobile layout.
- Three-browser WebRTC regression passed actual bidirectional audio/video, mesh, controls, reconnecting, meeting end and cleanup.
- API build: **zero warnings/errors**. Production web build passes unchanged budgets at **498.27 kB** initially.
- Live administrator check passed default-off policies, disabled preview, unsaved draft editing, desktop/390px layouts and logout. No policy, cleanup run, message or upload was created.
- Help manual updated to **72 pages / 63 illustrations**, with retention in **chapters 69–70**. PDF layout, search, zoom and contents links passed; editable Word XML/ZIP packaging passed.

## Local deployment and data

Migration **015-chat-retention.sql** adds the nullable purge timestamp and policy/run/file-deletion tables. It was applied twice after a verified database backup. Business-table counts and normalized content hashes matched before and after, including employees, accounts, meetings, participants, attendance, facility assignments, chat channels, roles, grants, attachments, messages and group membership.

The live database retains **12 employees, 11 accounts, 10 series, 13 meetings, 53 participant records, 14 attendance records and 11 facility assignments**. It has no saved retention policies or cleanup runs. Existing demo credentials remain valid.

The updated API is running on **7003**, and Angular on **4200**; both endpoints returned HTTP 200. Email remains in **Pickup** mode. Source backup, verified database backup, migration fingerprints, tests and live evidence are in `.local-tools/chat-retention-2026-11-26/`.

## Try it

Sign in with the existing administrator account, open **Facilities → Retention** and choose a facility conversation. The initial setting is **Keep indefinitely**. Enable reviewed cleanup and save a reason only when that conversation should have a retention policy; then preview and review the scope before confirming a batch. The manual explains the complete flow and what remains after cleanup.

## Remaining work

Closed-app push/chat email, larger-scale queries and multi-server coordination remain follow-up Chat work. Scheduled message cleanup and personal-data erasure require separate policies and implementation. Public hosting/domain/HTTPS, public TURN, cross-network/device checks, real SMTP and production backup/monitoring remain deployment work. The historical October audit still needs a facility-scope decision.

Sections below are historical delivery records; this section describes the current state.

---

## Earlier Private Chat groups — 26 November 2026

Implemented and running locally. Open **Chat → Private groups → New group** to create a conversation for selected colleagues in a shared facility conversation.

## Delivered

- Explicit membership with **Owner**, **Manager** and **Member** roles. Source facility permissions remain mandatory; administrator status alone does not grant group readership.
- Group creation, colleague selection, rename, add/remove, manager promotion/demotion, ownership transfer, leave, archive and restore. Creation/addition confirms that new members can read earlier group messages and shared files.
- Owners control group roles and ownership. Managers can rename and add/remove ordinary members. Each group's single owner must transfer ownership before leaving; a transfer makes the former owner a manager.
- Up to **50 members per group** and **20 active groups per owner**. Candidate results show the first 500 eligible people. Creation uses the existing **Send messages** and **Use private chat** source permissions; existing roles were not rewritten.
- Current membership and source rights protect messages, images, scanned documents, notifications and activity. Removal revokes subsequent access; suspension, account disablement and archived facilities override membership. Saved copies cannot be recalled.
- Private-group report content remains inside the group, including when its source moderator is not a member. Group roles do not grant additional source moderation rights.
- Version checks, serialized membership writes, a unique owner index, audit records and realtime refresh. A forced audit failure verifies that both sides of an ownership transfer roll back together.
- Archived content remains stored but unavailable for messages/downloads. Eligible members may see archived membership metadata; the eligible owner can restore the group. There is no automatic takeover if an owner loses source access.

## Verification

- Full API/PostgreSQL/SignalR suite: **329 passed, zero failed, one setup-only case skipped**. All **five group tests** also passed in a focused run with the additional forced-audit rollback check.
- Angular suite: **281 passed across 30 files**, including late responses, changed versions, consent and lost access in the group controls.
- Two-browser group workflow passed creation, history confirmation, messaging, manager roles, add/remove, access removal, archive/restore, transfer/leave and 390px layout.
- Existing three-browser Chat regression passed messages, replies/images, presence/typing, permissions, acknowledgements and mobile layout.
- Three-browser WebRTC regression passed actual bidirectional audio/video, mesh, controls, cleanup and persisted meeting end.
- API build: **zero warnings/errors**. Production web build passes all unchanged budgets, with **498.27 kB** initially. Group code is loaded with Chat.
- Live demo-account check passed group listing, source colleagues, history confirmation, desktop/mobile layout and logout. The check used a draft; no live group or message was created.
- Help manual updated to **70 pages / 61 illustrations**, chapters **67–68**, with verified PDF layout, search, zoom, contents links and editable Word XML/ZIP packaging.

## Local deployment and data

Migration **014-chat-groups.sql** extends channel constraints and adds the membership table. It was applied twice after a verified database backup. Existing business-table counts and content hashes matched, including employees, accounts, meetings, participants, attendance, assignments, chat channels, roles, grants, attachments and messages.

The new API runs on **7003**. The Angular development server had stopped; it was restarted on **4200**, and both live endpoints were checked. Email remains in **Pickup** mode. Existing demo credentials and records are preserved.

Source backup, verified database backup, migration fingerprints, builds, test results and live evidence: `.local-tools/chat-groups-2026-11-26/`. Deploy the group-aware API with migration 014; older API builds lack private-group membership checks and cannot be used against a database containing groups. README documents compatible recovery and endpoint details.

## Try it

Sign in as **daniel.host**, choose **Chat → Private groups → New group**, select **Safety discussion**, add **Priya**, acknowledge history sharing and create the group. Sign in as **priya.cohost** in another browser to test messages. Open **People & tools → Group members & settings** to manage membership and roles.

## Remaining work

The next local Chat phase is retention and cleanup controls, with reviewed previews and explicit configuration before any content is removed. Closed-app push/chat email, larger-scale queries and multi-server coordination remain follow-up work. Public hosting/domain/HTTPS, public TURN, cross-network/device checks, real SMTP and production backup/monitoring remain deployment work. The historical October audit still needs a facility-scope decision.

Sections below are historical delivery records; this section describes the current state.

---

## Earlier Facility Chat document sharing — 25 November 2026

Implemented and running locally. Employees with upload permission can share scanned PDF, DOCX, XLSX and PPTX files in their authorized conversations.

## Delivered

- **Add document → checking → Scan passed → Send message**. Uploading alone leaves a private draft; the recipient sees a filename/size card and Download document after Send. Existing image previews remain available.
- 10 MB per file and three images/documents combined per message. The default rolling 24-hour document allowance is 50 MB per employee, with at most 20 pending attachments across both kinds.
- Format validation plus an actual Microsoft Defender scan on this local Windows installation. Office packages have bounded entry/expanded sizes and checks for macros, embedded objects, malformed paths and external relationships. PDF validation checks its signature/end marker; it is not a sanitizer.
- Failed, unavailable or timed-out scans produce no shareable record. There is no bypass switch. The optional loopback ClamAV adapter has success/rejection/error/truncated-response/timeout tests using a controlled protocol server; an installed ClamAV service has not been tested here.
- Private storage, SHA-256/size verification before sending and downloading, fresh session/channel permissions, uploader-only unsent access and download revocation after message removal or loss of access. Already downloaded copies cannot be recalled.
- Attachment downloads with no-store, no-sniff and sandbox headers. Existing cleanup also expires document drafts and removes recognized unreferenced document/staging files older than 24 hours.
- Clear upload feedback, document cards and responsive filename wrapping, within the existing web build budgets.

## Verification

- Full API/PostgreSQL/SignalR suite: **324 passed, zero failed, one setup-only case skipped**.
- Angular suite: **274 passed across 29 files**.
- Document browser workflow: two accounts, native file picker, real Microsoft Defender scan, private draft, message card, native download with exact bytes, removal revocation and 390px layout passed.
- Separate scanner protocol test passed clean/rejected/error/truncated/timeout responses and checked that failed scans leave no attachment rows/files.
- Existing three-browser Chat workflow passed, including replies/images, presence/typing, acknowledgements, role changes, suspension and mobile layout.
- Three-browser WebRTC regression passed real bidirectional audio/video, mesh, controls, cleanup and persisted meeting end.
- API build: **zero warnings/errors**. Production web build: **498.27 kB** initially, under the unchanged 500 kB budget; component CSS budgets pass without warnings.
- Live demo-account smoke passed the document picker, missing-file authorization response, desktop/mobile layout and logout. No live documents or messages were created.
- Help manual: **68 PDF pages / 59 illustrations**, chapters **65–66** added. PDF layout, search, zoom, contents links and editable Word XML/ZIP packaging passed.

An earlier regression run was interrupted by a machine time jump and API restart timeout. The results above come from completed fresh runs; interrupted logs are retained separately for diagnosis.

## Local deployment and data

Additive migration **013-chat-documents.sql** was applied twice successfully after a verified database backup. Business-table counts and content hashes matched before/after. No existing employee, account, meeting, participant, attendance or chat message was removed or rewritten.

The new API runs on port **7003**, with Angular on **4200**. Email remains in **Pickup** mode. Existing demo usernames/passwords remain unchanged. Preserved counts: **12 employees, 11 accounts, 10 series, 13 meetings, 53 participant rows, 14 attendance rows, 11 facility assignments and zero live chat messages**.

Source/DB backups, migration fingerprints, build/test logs, deployment metadata and live evidence: `.local-tools/chat-documents-2026-11-25/`. Scanner configuration and test commands are described in README under **Facility Chat documents**. Maintain the scanner and its definitions; a passed scan is not a guarantee against every threat.

## Try it

Sign in as **daniel.host** and **priya.cohost** in separate browsers. In **Chat → Safety discussion**, choose **Add document**, select a supported file, wait for **Scan passed**, then **Send message**. In the second browser, select **Download document**. Normal authorized employee accounts work too.

## Remaining work

The next local Chat phase is private groups with explicit membership and role controls. Retention/erasure policy, closed-app push/chat email, larger-scale queries and multi-server coordination remain follow-up work. Public hosting/domain/HTTPS, public TURN, cross-network/device testing, real SMTP and production backup/monitoring remain deployment work. The historical October audit still needs a facility-scope decision.

Sections below are historical delivery records; this section describes the current state.

---

## Earlier workspace Chat notifications — 25 November 2026

Implemented and running locally. Employees now receive Chat alerts while working on other application screens.

## Delivered

- Navigation badge for unread messages matching the employee's current channel permissions and notification choices. Each message counts once; counts above 99 display as 99+.
- Channel preferences saved to the account: **All messages**, **Mentions, replies & announcements** (default), or **Muted**. Private conversations include every message unless muted. Muting leaves message history, ordinary channel unread counts and acknowledgement tasks unchanged.
- Dismissible in-app alerts that open the relevant conversation. Initial sign-in and recovery after an interruption populate the badge quietly; bursts are grouped by channel. The visible conversation suppresses popups.
- Optional sound and generic browser notifications, disabled by default and saved per account/browser. Browser permission is requested only after the user enables it. Sound survives normal screen changes; sign-out closes audio and notifications.
- Shared browser storage/Web Locks coordinate duplicate alerts across tabs where available. Separate browser profiles can each notify. No message bodies are placed in OS notifications or stored in the alert-coordination cache.
- Notifications refresh every ten seconds, on visibility changes and Chat refreshes. Background tabs may be delayed. Authorization is rechecked on each request; stale responses from an earlier account are discarded, including account switches in another tab.
- Notification code loads separately after sign-in. Existing Chat activity and WebRTC transports are unchanged.

## Verification

- Full API suite: **320 passed, zero failed, one setup-only case skipped**.
- Angular suite: **271 passed** across 29 test files, including consent, duplicate claims, sound/navigation, account switching, failures and logout.
- Browser workflows passed workspace alerts, conversation navigation, persisted preferences, mute preservation, read updates, access loss, logout and 390px layout, plus the existing three-browser Chat workflow.
- Three-browser WebRTC regression passed real bidirectional audio/video, mesh, controls, cleanup and persisted meeting end.
- API build: zero warnings/errors. Production web initial bundle: **494.54 kB**, below the unchanged 500 kB warning budget.
- Live endpoint and UI checks passed with the existing demo account: defaults, quiet badge, preferences and logout. No live messages were sent or preferences changed.
- Help manual updated to **66 pages / 57 illustrations**, chapters **63–64**, with verified PDF layout, search/zoom/contents links and editable Word packaging. PDF export now streams bounded chunks so larger manuals do not rely on a single large WebSocket response.

## Local deployment

Additive migration **012-chat-notifications.sql** creates only the employee/channel preference table. It was applied twice to verify repeatability. Existing business-table counts and content hashes matched before/after migration. The database backup catalog was verified before applying it.

API: port 7003. Application: port 4200. Email remains in Pickup mode. Existing demo credentials are unchanged.

Source backup, database backup, content fingerprints, build/test logs and deployment evidence: `.local-tools/chat-notifications-2026-11-25/`.

## Try it

Sign in as **daniel.host** and **priya.cohost** in separate browsers. Leave Priya on **Overview**. In Daniel's **Chat → Safety discussion**, mention Priya and send a message. Priya receives a Chat badge and an alert that opens the discussion. Expand **Notification preferences** in a conversation to change its mode or opt into sound/browser alerts.

## Remaining work

Closed-app push notifications and chat email delivery are not implemented. Browser alerts require the application to remain open, browser permission and a supported secure context. Sound may require a new user gesture after reopening. Public hosting/TURN/SMTP and production operations, document attachments and scanning, private groups, retention/erasure and multi-server coordination remain follow-up work.

---

## Earlier Facility Chat presence and typing — 25 November 2026

Implemented and running locally. Chat now shows colleagues who have the selected conversation open in a visible browser tab, plus a temporary typing indicator.

## Delivered

- Channel-specific activity for discussions, announcements and private conversations. Multiple tabs count an employee once.
- Existing session and channel permissions are checked on activity commands and during realtime updates. Read-only members can view but cannot type; suspension and lost source-channel rights remove access to private-chat activity.
- Typing shares only a channel ID and a boolean, never draft text. It clears on idle, blur, send, channel changes and leaving Chat; server expiry is six seconds.
- Viewing renews every ten seconds with a 35-second server lease. Hidden tabs and Mentions & notices stop viewing; reconnects clear stale activity. These signals are temporary, with no new database table, message, read receipt or attendance record.
- Policy reads outside an existing transaction now use repeatable-read isolation, so roles, grants and restrictions are read consistently.
- Accessible typing status and responsive activity labels, with all existing web build budgets retained.

## Verification

- Full API suite: **316 passed, zero failed, one setup-only case skipped**. After the final policy-read change, all **16 facility, chat and activity checks** passed again.
- Angular suite: **263 passed** across 28 test files.
- Three-browser Chat workflow passed presence, typing, view changes, permissions, messages/replies/images, acknowledgements and mobile layout.
- Three-browser WebRTC regression passed bidirectional audio/video, mesh, controls, leave/rejoin, meeting end and media cleanup.
- API build: **zero warnings/errors**. Production web initial bundle: **490.23 kB**, below the unchanged 500 kB budget.
- Live two-browser check with Daniel and Priya passed presence, typing, clearing drafts and logout cleanup. No messages were sent; business counts were unchanged.
- Help manual: **64 PDF pages / 55 illustrations** with chapter **62**. PDF layout, search, zoom, contents links and editable Word packaging verified.

## Local setup and testing

The new API build runs on port 7003 and the application on port 4200. No database migration is required. Email remains in Pickup mode.

Sign in as **daniel.host** and **priya.cohost** in separate browsers. Open **Chat → Safety discussion** in both, type in one and watch the other. Clear the draft without sending, then switch one browser to **Mentions & notices**.

Existing demo passwords and records are preserved: **12 employees, 11 accounts, 10 series, 13 meetings, 53 participant rows, 14 original attendance rows, 11 facility assignments and zero live chat messages**.

Source backup, test/build logs, prior API process metadata and live evidence are under `.local-tools/chat-activity-2026-11-25/`.

## Remaining work

Activity currently supports one API instance and resets when that process restarts. Chat push/email notifications, non-image attachments and malware scanning, retention/erasure, larger private groups and multi-server support remain future work. Public hosting, domain/HTTPS, public TURN, separate-network/device testing, SMTP delivery and production operations remain deployment work. The historical October audit still needs an explicit facility-scope decision.

---

## Earlier shared facility integration — 25 November 2026

Implemented and running locally. The existing facility tree now supports employee management, meeting series, participant selection and reporting.

## Delivered

- Employee primary-facility selection with an atomic profile/assignment transaction. Transfers end the old primary by default; keeping it as an additional assignment is explicit. Historical assignments, other additional assignments and legacy Plant/Department text are retained.
- Facility selection on meeting series with optimistic versions. Each new occurrence stores its facility ID, label path and ancestor IDs. Series edits, hierarchy moves and renames do not rewrite recorded occurrence history.
- Administrator preview/apply for legacy series and optional existing unlinked meetings. Department-name suggestions require review, ambiguous matches remain choices, stale previews reject atomically, and existing links are protected.
- Facility filtering for participant candidates using primary/additional assignments and descendants. It does not add people or expand meeting access.
- Facility filters across Insights totals, attendance coverage and both work queues, using recorded occurrence hierarchy and existing organizer scope. Reports, HTML exports and CSVs include recorded facility metadata.

## Verification

- Full API suite: **312 passed, zero failed, one setup-only case skipped**.
- Angular suite: **257 passed**.
- Browser workflow: employee creation/transfer, series facility, participant filtering, explicit legacy mapping, Insights and mobile layout passed using a disposable database and the real development proxy.
- Three-browser WebRTC regression: bidirectional audio/video, mesh, device controls, leave/rejoin, meeting end and media cleanup passed.
- API build: zero warnings/errors. Production web initial bundle **490.23 kB**, below the unchanged 500 kB warning budget.
- Help manual: **63 PDF pages / 54 illustrations**, chapters 57–61 added. No content/footer overlap; contents, search, zoom, links, Word XML and archive packaging verified.
- Live API/UI smoke passed. Employee, occurrence (excluding new facility metadata), participant and attendance content hashes match before/after; original counts preserved.

## Local data and deployment

Additive migration 011-meeting-facilities.sql applied and its repeatability checked. The local API runs the new build on port 7003; Angular serves the updated application on port 4200. Email remains in Pickup mode.

Reviewed demo mapping: **9 series / 12 occurrences** linked to North Plant / Safety or South Plant / Operations after examining their seed definitions, physical locations and organizer assignments. **Series 8, October audit review**, is deliberately unlinked: its Head Office location and Safety department are ambiguous. Use Facilities & chat → Meetings to resolve it after deciding its intended organizational scope.

Preserved counts: 12 employees, 11 accounts, 10 series, 13 meetings, 53 participant rows, 14 original attendance rows and 11 employee facility assignments. Demo credentials are unchanged; no live chat messages were created during verification.

Backup and evidence: .local-tools/facility-integration-2026-11-25/. Includes source backup, verified PostgreSQL backup, reviewed mapping decisions, before/after evidence, builds, API/unit/browser/WebRTC logs. Business-write tests used disposable databases.

## Remaining work

The unlinked historical audit needs an explicit scope decision. Public hosting, HTTPS/domain, public TURN, separate-network/device testing, real SMTP delivery, production backups/monitoring and multi-server scaling remain outside local development. Chat notifications beyond the app, retention/erasure, non-image attachments, antivirus scanning and larger private groups remain future improvements.

---

## Earlier Facility Chat development — 25 November 2026

Facility Chat is implemented locally. It extends the existing project without resetting users or meeting data.

## Delivered

- Configurable facility types/tree, branch impact review, archive/restore, optimistic versions, primary/additional employee assignments and reviewed legacy mapping.
- Dynamic chat roles, scoped/expiring grants, descendant audiences and an administrator access preview. Existing application and meeting roles are preserved.
- Persisted discussions, announcements, replies/threads, mentions, in-app notices, private image uploads, reactions, pins, search, pagination and unread markers.
- Reviewed announcement audiences, explicit acknowledgements and permission-controlled two-person private conversations.
- Read-only/suspension restrictions, expiry, reports/resolution, message removal/revisions and configuration/moderation audit.
- Lazy-loaded Chat and Facilities & chat screens; responsive channel selection, plain-text rendering and retry-safe sends.
- A separate SignalR hub with session/policy revalidation, a durable event outbox and HTTP content authorization. Policy versions cover rapid restriction changes; the UI queues refreshes received during an in-flight load and clears cached moderation evidence when rights change.

## Verification and local setup

- 255 Angular tests passed.
- Full API regression: 306 passed, zero failed, one setup-only case skipped.
- Focused facility/chat contracts rechecked after the final realtime correction.
- Three-browser chat workflow verifies actual proxy/native WebSockets, configuration, access preview, messages/edits/replies/images, acknowledgements, live role loss, suspension/restoration, persistence and mobile layout.
- Existing three-browser WebRTC regression passed bidirectional audio/video, mesh behavior, controls, media cleanup and persisted meeting end.
- API build has no warnings/errors. Production web build remains below the unchanged 500 kB initial budget; new feature styles also meet their budgets.
- Live smoke verified six demo logins, department boundaries, a real chat WebSocket, all three hub proxies, untrusted-origin rejection and unchanged business counts.
- Help manual updated to 58 pages with 49 illustrations, including chapters 50–56. PDF layout, contents/search, image links, editable Word packaging and offline HTML verified.

Additive migrations 009-facilities.sql and 010-facility-chat.sql were applied. Local demo setup: 5 facility types, 12 facilities, 11 assignments, 5 chat roles, 5 scoped grants and 9 channels. Existing counts remain 12 employees, 11 accounts, 10 series, 13 meetings, 53 participant rows and 14 original attendance rows. Live chat channels start empty.

Test **daniel.host** and **priya.cohost** in separate browser profiles, then open Chat → Safety discussion. **mira.employee** belongs to Operations and demonstrates separation. **asha.organizer** manages North Plant and can publish unit announcements. **demo.admin** manages facility/chat configuration.

Private backup and evidence: .local-tools/facility-chat-2026-11-25/. This includes a database backup from before the additive migrations, source backup, tests/build logs and live verification. Existing demo passwords are unchanged.

## Follow-up scope

Public hosting/TURN/SMTP deployment remains separate. Facility chat supports one API instance and small workplace datasets. Push/email notifications for chat, automatic retention/erasure, antivirus scanning, non-image files, larger private groups, richer hierarchy-type constraints and multi-server scaling remain future work. Current readers can see earlier channel history. Meeting-room chat remains temporary; facility chat is persistent.

---

## Earlier five-feature development batch - 25 November 2026

Approved scope: complete the first five roadmap areas locally, preserving existing accounts and demo data.

| Order | Area | Result |
| --- | --- | --- |
| 1 | Meeting reports | Summary/minutes HTML downloads, action CSV, fresh printable/PDF view; draft visibility follows existing permissions |
| 2 | WebRTC tools | Screen sharing, camera/microphone selection, temporary room chat; explicit media consent and cleanup preserved |
| 3 | Insights | Planner-scoped date/department/type filters, monthly original attendance coverage, overdue actions and minutes preparation/approval queues |
| 4 | Email | Transactional outbox, local captures, SMTP adapter, recipient revalidation, retry/status/preview; invitations, reminders and employee lifecycle notices |
| 5 | External guests | Expiring single-use links, separate guest sessions, limited lobby/room, employee/guest calls, replacement/revocation and separate guest visits |

All five are implemented and running locally. New routes are lazy loaded. Production build initial size: 481.49 kB, below the unchanged 500 kB warning budget. Existing NgModule Angular, .NET services, PostgreSQL and SignalR/WebRTC architecture retained.

## Verification

- 247 Angular tests passed.
- Full API regression: 293 passed, zero failed, one setup-only case skipped.
- Additional focused email/guest run: 10 passed (4 email, 6 guest), including an added distinct-guest identity/unused-link-expiry case.
- Meeting reports: two-browser downloads, permission loss, print and PDF checks passed.
- Insights: browser filters, queues and mobile layout passed.
- Three-browser WebRTC regression passed real audio energy/video frames, screen sharing, device controls, chat, leave/rejoin, meeting end and cleanup.
- Guest browser workflow passed through a temporary Angular server using the actual proxy rules and native WebSockets: guest/employee media, chat, screen sharing, mobile layout, same-tab replacement links, revocation, visits and local email preview.
- SMTP exercised only against a loopback test server. No external email sent.
- API build: no warnings/errors. Production Angular build passed.
- Live local smoke checks passed for reports, Insights, guest management, Pickup email and both hub proxies. No business records were changed by these checks.
- Illustrated manual: 51 PDF pages, 44 illustrations; layout, image links, contents search and zoom validated. WebRTC learning guide: 10 PDF pages. Editable Word and offline HTML versions regenerated.

## Local deployment and data

Migrations 007-email-outbox.sql and 008-external-guests.sql applied. The API and Angular servers were restarted with the new code and /guestHub proxy. Email uses Pickup mode; messages are captured on disk rather than sent externally.

Private backup: .local-tools/development-five-2026-11-25/database-before-email-guests.backup.
Before/after counts match: 12 employees, 11 accounts, 10 series, 13 meetings, 53 participant rows and 14 original attendance rows.
Source backup: .local-tools/development-five-2026-11-25/source-before/ (excludes configuration/secrets).
Verification logs are under the same private development directory. Business-data test fixtures used disposable databases.

## What remains outside this batch

Public hosting/domain/HTTPS, a real TURN service and separate-network/device testing, SMTP provider credentials/sender configuration, production secrets/key retention, backup/restore and monitoring. Guest email currently sends invitations; replace links when a guest needs a fresh invitation after schedule changes. Meeting-room chat is temporary, and guest visits remain separate from employee attendance/Insights. Recording, large-room SFU, multiple API instances, multi-step approvals and incident integration are later work.

For use instructions, see help-manual chapters 44-49 and the latest five-feature section of README.md.
