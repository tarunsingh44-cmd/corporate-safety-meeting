# SafetyMeet
## A beginner’s guide to Corporate Safety Meeting

**Plan a meeting. Bring people together. Record outcomes and follow through.**

User help manual • Local project edition • 26 November 2026

This manual explains the application as it works today. Start with the workflow, follow the example, and use the later chapters when you need help with a specific task.

![The working journey, from account access through attendance, minutes and follow-up actions.](manual-assets/workflow.svg)

**Example throughout:** Asha organizes a weekly safety briefing. Daniel hosts it. Mira attends. Noah is assigned but does not join. Jordan administers their accounts.

Screenshots show the actual application with fictional training and demo records. Camera images are synthetic test patterns. No real credentials or real incident records are included. Your names, dates, counts and available choices may differ.

---

## Contents and reading paths

**New to the project?** Read chapters 01–04, then follow 10–23 in order. **Just attending?** Read 07, 18–24. **Setting up access?** Read 05–08. **Something is wrong?** Start at 29–30.

[[CONTENTS]]

The PDF is designed for reading and printing. The HTML version has a contents sidebar, chapter search and screenshots you can enlarge. The Word version is editable. Chapter numbers are the same across all versions.

---

## 01 • The whole workflow at a glance

The project takes a meeting from planning through a live room to attendance, minutes and follow-up actions. Here is the order to follow.

| Step | Person responsible | What happens |
| --- | --- | --- |
| 1. Account access | Administrator | Create sign-ins for employees. Each person changes their temporary password. |
| 2. Meeting series | Organizer / administrator | Name the meeting, choose its type and mode, and decide whether it repeats. |
| 3. Schedule | Organizer / administrator | Set the first date, local start/end times, time zone and location/online setting. |
| 4. Generate occurrences | Organizer / administrator | Create the actual dated meetings. A recurring series also needs a recurrence rule. |
| 5. Assign and invite | Organizer / administrator | Assign roles and prepare the agenda; publish invitations to participants' app inboxes. |
| 6. Start | Host / co-host / owner / administrator | Change the occurrence from Scheduled to Active. |
| 7. Join and talk | Authorized attendees | Join the room for attendance; choose audio/video separately. |
| 8. End and review | Host ends; authorized users review | Review attendance; the owner/admin approves and finalizes minutes. |
| 9. Follow up | Owner/admin assigns; assignee works | Set action owners and due dates, record progress and complete the work. |

**The fastest path for a first practice meeting:** choose **Recurring: No**, save a schedule, open **Recurrence**, and choose **Generate one occurrence**. Then add participants and start it.

> A saved series or schedule is not yet a dated meeting. If the dashboard is empty, check whether you generated an occurrence.

---

## 02 • Series, schedule, recurrence and occurrence

These four words describe different parts of the plan.

![One series and schedule can generate several occurrences. Each occurrence has its own participants, status, room and attendance.](manual-assets/concepts.svg)

| Word | Plain meaning | Our example |
| --- | --- | --- |
| Series | The reusable meeting plan or family | Weekly safety briefing, code prefix SAFE |
| Schedule | The starting date, time zone, time and place | 6 November 2026, 09:30–10:00, Asia/Kolkata, online |
| Recurrence | The repetition rule | Every Friday, three occurrences |
| Occurrence | One actual dated meeting | SAFE-000001 on 6 November; SAFE-000002 on 13 November |

**Three different actions:** saving a schedule stores a plan; generating creates occurrences; starting activates one occurrence. None of these actions automatically performs the next one.

Participants are assigned to an **occurrence**. Adding Mira to the first Friday does not automatically add her to every later Friday. Editing a series, schedule or recurrence rule does not rewrite already generated meetings.

---

## 03 • Understand your role

There are **workspace roles** and **meeting roles**. A workspace role belongs to your account. A meeting role belongs to your assignment on a particular occurrence.

| Role | What it allows in this version |
| --- | --- |
| Administrator | Manage all meetings and employee accounts; review all attendance. The initial owner account is protected. |
| Organizer | Create series and manage the schedules, recurrence, occurrences and participants for series they own. |
| Employee | See meetings they are assigned to and participate in eligible active rooms. |
| Host / Co Host | Adds Start/End, discussion-progress controls and full attendance review for that occurrence. |
| Participant | Attend the assigned meeting and review their own attendance. |

An Employee can be a Host. That does **not** turn the account into an Organizer: it does not grant participant management, cancellation or rescheduling. An Organizer sees unrelated meetings only when separately assigned to them; ownership permissions do not transfer to those meetings.

| Training person | Workspace role | Assignment in the first briefing |
| --- | --- | --- |
| Jordan Lee | Administrator | Account administrator |
| Asha Rao | Organizer | Series owner and Co Host |
| Daniel Thomas | Employee | Host |
| Mira Patel | Employee | Participant |
| Noah Singh | Employee record only | Assigned participant; no recorded visit |

> Your sidebar and buttons reflect your permissions. A missing planning menu is normal for an Employee. Ask the organizer for the correct meeting assignment rather than sharing another person’s login.

---

## 04 • What is available today?

| Area | Current state |
| --- | --- |
| Local sign-in, account setup, password changes | Working local workflow |
| Employee account provisioning, reset and disable | Administrator screen available |
| Employee directory: add, edit, archive and restore | Administrator screen available |
| Series, schedules, recurrence and generation | Working planning screens |
| Participant add/edit/remove/restore | Available per occurrence |
| Agenda topics, presenters, estimates and ordering | Available before Start; attendees can read the plan |
| Start, end, cancel and reschedule | Validated controls with activity history |
| Live room and small-group audio/video | Implemented; direct calls and local TURN UDP/TCP tests verified |
| Attendance recording and review | Room visits saved automatically; review screen available |
| Reviewed attendance outcomes | Owner/admin can approve or withdraw an outcome after End, with reason and history (chapter 42) |
| Minutes and decisions | Private drafts, approval/finalization, administrator reopening and revision history are available; see chapter 36 |
| Discussion progress / advanced approvals | Topic statuses and history available (chapter 41); multi-step approvals remain pending |
| Action items | Owners, dates, priorities, progress/completion, overdue filters and retained history; see chapter 37 |
| Automatic email invitations and reminders | Email outbox and local capture available; SMTP configuration needed for external delivery (chapter 47) |
| App inbox and meeting reminders | Invitations, personal responses, read receipts, manual/automatic reminders and change notices; see chapters 38–40 |
| Attendance reporting/export | Scoped meeting/personal report and three CSV downloads (chapter 43) |
| External guests and wider reporting | Guest links, Insights and report exports available (chapters 44-49); incident integration remains future work |
| Screen sharing, chat and device picker | Available in the room (chapter 45); recording remains future work |
| Public internet deployment | Not deployed; no public server/domain is configured |

Plan agendas and invitations before Start. Record discussion, minutes and actions during the meeting. After End, review attendance, export reports, finalize minutes and follow up actions (chapters 35–43). Email capture is available (chapter 47); multi-step approvals remain pending.

---

## 05 • Start the local workspace

**For the project owner/developer.** Other users can skip this once the workspace is running. The local project needs PostgreSQL, the API and Angular running together.

| Part | What it does | Local address |
| --- | --- | --- |
| PostgreSQL | Stores employees, meetings, accounts and attendance | Uses the API’s configured connection |
| ASP.NET API | Validates actions, reads/writes data and connects the room | https://localhost:7003 |
| Angular app | The screens you use | http://localhost:4200/CorporateSafetyMeeting.Web/ |

1. Start PostgreSQL using your existing local installation.
2. Open the API solution in Visual Studio and run its **https** profile. After code changes, rebuild/restart it.
3. Open a terminal in the Web project folder and run:

```powershell
npm.cmd start
```

4. Open the app address above in your browser. Keep both the API and Angular running while you work.

An alternative API launch, from the Web project directory, is:

```powershell
dotnet run --project "../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API/CorporateSafetyMeeting.API.csproj" --launch-profile https
```

Do not launch a second copy if Visual Studio is already running the API. Swagger at `https://localhost:7003/swagger/index.html` is a developer API reference, not the normal meeting application.

> `localhost` means this computer. Sending a localhost link to another computer does not connect it to your application. Public hosting and cross-network calling require the separate deployment work described in chapter 32.

---

## 06 • First-time administrator setup

**Use this only when the application has no account yet.** After setup, the same route becomes the normal sign-in screen.

![First-time setup form. The setup key and password fields are deliberately empty.](manual-assets/01-setup.png)

1. Open the app. Look for **Create your workspace account**.
2. Open `.local/setup.key` inside the API project and paste the value into **Local setup key**. Keep the key private; this manual does not contain it.
3. Enter your name, email, username and password. Usernames accept 3–64 letters, numbers, dots, underscores or hyphens. Passwords require 12–128 characters.
4. If you already have an employee record, enter its exact employee code. Otherwise leave that field blank to create your own employee record.
5. Confirm the password and choose **Create administrator account**. Then sign in with the account you created.

**Expected result:** one protected administrator account, linked to an employee. Setup does not automatically sign you in and cannot create a second owner after completion.

If setup is unavailable, ask the developer to check API startup and the setup-key configuration. Do not delete an existing account database just to make this screen reappear.

---

## 07 • Sign in and activate a new account

![The normal sign-in page. Use your own username and password.](manual-assets/02-sign-in.png)

1. Enter your username and password, then choose **Sign in**.
2. If an administrator gave you a temporary password, the app opens **Account** first. Enter the temporary password as **Current password**.
3. Choose a different personal password, confirm it, and choose **Change password**.
4. Sign in again using the new password. Changing a password signs you out on every device.

![New employees must change their temporary password before opening meeting screens.](manual-assets/05-first-password.png)

Use your name/account link near the sidebar footer to change your password later. **Sign out** ends your current session. For a forgotten password, contact the administrator; there is no self-service email reset screen.

> The people and usernames in these screenshots are training examples, not ready-made accounts in your application. No demonstration password is needed to follow the manual.

---

## 08 • Give other employees access

**Administrator task:** start at **Employees → Add employee**.

![The employee directory shows contact details, team and login access.](manual-assets/27-employees.png)

1. Enter the person's name, a unique employee code and email. Department, phone, designation, plant and reporting manager are optional.
2. Choose **Save and create login**. The new employee is already selected in Employee accounts. **Save employee** alone creates a record without a login.
3. Enter a unique username. Choose **Organizer** for someone who plans meetings, or **Employee** for someone who mainly attends. Enter and confirm a temporary password, then choose **Create account**.
4. Share credentials privately. The person signs in, changes the password and signs in again. Add them to each meeting's participant list. Normal users can use WebRTC; special RTC accounts are not required.

**Edit** updates the employee's details while keeping their meeting identity. Employee codes are unique across active and archived records, ignoring case. Each employee can have one account.

**Archive** disables sign-in, revokes sessions and removes the person from new participant choices. Active calls disconnect; meeting assignments and attendance history remain. The workspace owner cannot be archived.

**Restore** makes the employee available again but keeps their login disabled. Select **Manage login**, set Sign-in access to **Enabled**, and confirm. An employee without a login uses **Create login**.

In Employee accounts, **Edit access** changes a role or disables sign-in. **Reset password** requires another password change. If a choice is missing, check the directory's Active/Archived filter and whether a login already exists. The UI does not create additional Administrators.

---

## 09 • Find your way around

![Asha’s dashboard shows the actual occurrences generated for her series.](manual-assets/13-dashboard.png)

| Screen | Use it for |
| --- | --- |
| Overview | Your meetings 20 at a time: Today, Next 7 days, Upcoming, In progress, Overdue, Past or All; search, status and date filters |
| Plan a meeting (green button at the top of the menu) | Create a one-off or repeating meeting with its people on one page |
| Meeting setup | The detailed steps behind a meeting, numbered on the page: 1 Series, 2 Dates & place, 3 Repeat & create, 4 People |
| Agenda (from meeting details) | Plan topics; track discussion status and shared history during the meeting |
| Employees | Administrator-only directory, profile edits, archive and restore |
| Employee accounts | Administrator-only sign-in management |
| Meeting details | Start/end/cancel/reschedule, open the room and review attendance |

The Overview groups meetings under headings (In progress, Today, Tomorrow, This week, Later, Last 7 days, Earlier) and shows 20 at a time; use **Previous** and **Next** below the list. The numbers on the cards count each view, whatever you type in the search box.

The **How SafetyMeet works** box on the Overview shows the main steps for your role; close it with × and bring it back with **How it works**. On a meeting's page, the workspace is grouped as **1 Prepare, 2 Meet, 3 Follow up**, and the step the meeting is at is marked **Now**.

Select a meeting on the Overview to work with that occurrence. Use its **Manage participants** link to avoid choosing the wrong occurrence. A normal Employee primarily sees the Dashboard; planning menus are hidden.

On a narrow screen, use the menu button at the top left to open navigation. A screen saying **No matching meetings** can mean your search/filter excludes them. Clear the filters before concluding that a meeting is missing.

---

## 10 • Create a meeting series

**Organizer or administrator:** open **Meeting Series → + Create Meeting**. Although the button says “Create Meeting,” this form creates a **series**.

![The sample recurring online series before saving.](manual-assets/06-series.png)

| Field | What to enter |
| --- | --- |
| Meeting Code Prefix | A short recognizable prefix, such as SAFE; up to 20 characters |
| Meeting Title | A clear name, such as Weekly safety briefing; up to 200 characters |
| Meeting Type | An available type from master data; it determines whether recurrence is allowed |
| Meeting Mode | Online, Physical or Hybrid |
| Recurring | Yes for a repeating plan; No for a one-off meeting |
| Active | Yes to make the series available for scheduling and generation |

Choose **Save Meeting**. The saved series appears in the list. An Organizer owns the series they create; another Organizer does not automatically receive its planning permissions.

**Expected result:** a reusable plan, with no actual meeting occurrence yet. Next, create its schedule. **Deactivate** makes a series inactive; it is not a replacement for cancelling an already generated occurrence.

---

## 11 • Add the schedule

Open **Schedules → + Create Schedule** and select the series you just created.

![Example schedule: 6 November, 09:30–10:00, Asia/Kolkata, online enabled.](manual-assets/07-schedule.png)

1. Set **Meeting date** to the first intended meeting date.
2. Set **Start time** and **End time**. End must be later than start on the same day; overnight schedules are not supported by this editor.
3. Enter the IANA time zone, such as **Asia/Kolkata**. Use the intended meeting zone consistently.
4. For **Physical** or **Hybrid**, provide a location. For **Online** or **Hybrid**, set **Online attendance enabled** to **Yes** when audio/video is intended.
5. Choose **Save Schedule** and verify the row in the schedule list.

**Expected result:** an active schedule attached to the series. No occurrences are created by saving it.

Changing this schedule affects later generation requests, not existing occurrences. To move an already generated meeting, open that occurrence and choose **Reschedule** before it starts. If several active schedules exist for a series, select the intended schedule explicitly when generating.

---

## 12 • Configure a repeating meeting

Open **Recurrence**, choose the series and select **Configure recurrence**. This is available only when the series is recurring and its meeting type allows recurrence.

![Weekly example: every Friday, ending after three intended occurrences.](manual-assets/08-recurrence.png)

| Choice | Meaning |
| --- | --- |
| Frequency / Repeat every | Daily, Weekly, Monthly, Quarterly or Yearly; the interval counts those units |
| Weekly weekdays | Select the days required. Weeks begin Monday; dates before the schedule start are skipped. |
| Day of month | Optional for monthly/quarterly/yearly rules. Blank uses the schedule’s day. Short months use their last day. |
| Month | Optional for yearly rules. Blank uses the schedule’s month. |
| After a number | Generate a fixed number of intended dates, up to 1,000 |
| On a date | Include eligible dates through the chosen end date |
| No end date | This implementation generates one year from the schedule start, not an endless rolling schedule |

Choose **Save recurrence**. This saves the rule only. Use generation in the next chapter to create meetings. Repeating generation of “No end date” does not extend its one-year window automatically.

---

## 13 • Generate the actual occurrences

On **Recurrence**, go to **3. Generate occurrences**. Select the intended active schedule. **Recorded by** is your signed-in identity; you do not choose another employee as the actor.

![Three dated occurrences now exist. Each code opens its own meeting details.](manual-assets/09-generation.png)

1. Check the series, schedule, local time and time zone.
2. Choose **Generate occurrences**.
3. Read the result message and the **Occurrences for this series** table.
4. Open an occurrence code, or find the meeting on the Dashboard.

In our example, the rule creates Fridays **6, 13 and 20 November 2026**, each at 09:30–10:00. The codes identify different meetings, even though their title is the same.

Generation adds missing dates and preserves existing meetings. Repeating the same generation adds no duplicates through this workflow. Existing occurrences, including cancelled ones, count toward the intended total. Removing a recurrence rule does not remove generated meetings.

> Invitations are not sent by generation. Assign the required people to each occurrence separately.

---

## 14 • Create a one-off meeting

A one-off meeting still follows **series → schedule → occurrence**. It simply does not need a repeating rule.

1. Create a series with **Recurring: No**.
2. Save its schedule.
3. Open **Recurrence** and choose that series.
4. Select its schedule and choose **Generate one occurrence**.
5. Open the generated occurrence and add participants.

![The Recurrence page is also the place to generate a single meeting.](manual-assets/10-one-off.png)

Our second example is **Site safety walk-through**: a Physical meeting at **Safety training hall**, scheduled for 7 November at 11:00–11:30. It produces one occurrence, not a recurring rule.

**Expected result:** one Scheduled meeting visible on the Dashboard. You can later start it, record attendance in the room, end it and review the record.

---

## 15 • Add participants and assign the host

Open the occurrence’s **Meeting details → Manage participants**. Verify the meeting code and date at the top, then choose **+ Add participant**.

![Daniel is assigned as Host for the selected occurrence.](manual-assets/11-participant-form.png)

| Field | Guidance |
| --- | --- |
| Employee | Select the person’s existing active employee record |
| Role | Choose Host / Co Host for a person allowed to start/end; Participant for an attendee |
| Invitation status | Administrative label until publication; afterward responses come from the recipient's Inbox. New notices also enter the email queue; Pickup mode captures them locally (chapter 47). |
| Attendance status | An older roster field; leave Not recorded for the ordinary room workflow |
| Attendance required | Required or Optional; it does not itself record presence |
| Remarks | Optional planning context, up to 500 characters |

Choose **Save participant** and repeat for the other people. In the example, Asha is Co Host, Daniel is Host, and Mira and Noah are Participants.

Adding a participant does not create their sign-in account. The employee must also have an enabled account before they can use the room. Each later occurrence needs its own assignments.

---

## 16 • Maintain the participant roster

![The roster is tied to one meeting occurrence, with separate roles and administrative status fields.](manual-assets/12-participants.png)

**Edit** changes role, required/optional attendance and remarks. Invitation labels can be edited only before publication; afterward the recipient responds in Inbox. Employee/occurrence identity stays fixed. **Remove** disables meeting and inbox access for that assignment while retaining history.

To bring someone back, choose the **Removed** tab and **Restore** their existing record. Do not add a second copy of the same employee. Restoration keeps the original identity and history.

Use search to find an employee. If you opened Participants directly from the sidebar, check **Meeting occurrence** before saving anything. If it is empty, generate an occurrence first.

> There are two different attendance concepts in the current project. The Participants editor’s attendance-status dropdown is an administrative roster field. The room records actual visits in dedicated attendance tables, and **Review attendance** reads those records. Choosing “Present” in the roster does not create a room visit or prove attendance.

A missing **Manage participants** link normally means you do not own/manage that meeting. A Host assignment grants start/end and review rights, not roster editing.

---

## 17 • Read meeting details and status

Meeting details is the control centre for one occurrence. Check the title, code, date, scheduled times, location and current status before acting.

![The allowed lifecycle transitions. Rescheduling changes the plan before the meeting starts.](manual-assets/lifecycle.svg)

| Status | What you can normally do, with the correct permission |
| --- | --- |
| Scheduled | Start, reschedule or cancel; participants cannot join yet |
| Draft | Reschedule or cancel when allowed; it is not ready for room participation |
| Active | Join/leave the room and end the meeting; no cancellation or rescheduling |
| Completed | Review records; it cannot be restarted |
| Cancelled | Review its cancellation/history; it cannot be restarted |

**Meeting activity** records lifecycle events, the employee who performed them and the event time. The server checks eligibility and permissions again when you submit. If someone else has already acted, refresh the meeting rather than repeatedly submitting.

Scheduled times are the original local planning clocks. New actual start/end and activity times are recorded in UTC. A scheduled meeting does not automatically start when its planned time arrives.

---

## 18 • Start the meeting

Before starting, prepare the agenda using **Meeting details → View agenda** (chapter 35). Starting makes agenda planning read-only.

**Host, Co Host, owning Organizer or Administrator:** open the Scheduled occurrence. Choose **Start meeting**, read the confirmation and choose **Confirm start**.

![The assigned Host can confirm the start. Organizer-only reschedule/cancel controls are absent.](manual-assets/17-start.png)

**Expected result:** the status becomes **Active**, actual start time is saved and **Open meeting room** becomes available. Starting does not automatically join you to the room or activate your camera/microphone.

![Opening the room displays a lobby. Joining is a separate action.](manual-assets/18-lobby.png)

Participants can refresh their meeting details after the host starts it. The app’s own room is opened through **Open meeting room**. An optional **Open meeting link** is a separate link stored on the occurrence; it is not required for the built-in room and does not replace Start/Join.

If Start is absent, check your role, occurrence status and series eligibility. Completed and Cancelled meetings cannot be restarted. The training screenshots were started manually before their planned date; actual timestamps record when Start was pressed.

---

## 19 • Join first, then choose your media

In the lobby, choose **Join room**. Your membership appears in **In the room**, and your attendance visit begins. Your camera and microphone remain off until you choose a media option.

![These options appear after joining an eligible online/hybrid room.](manual-assets/19-media-options.png)

| Choice | What it does |
| --- | --- |
| Connect camera & mic | Requests both devices and joins the media call |
| Audio only | Requests the microphone; your camera remains off |
| Listen only | Receives the call without requesting local camera or microphone |

If the browser asks for permission, allow the devices you intend to use. If you deny permission, you can stay in the room for attendance or choose Listen only. Browser permission is per site/profile; a later change in the browser’s site settings may be needed before retrying.

**Two separate indicators:** the member list shows room presence; the audio/video count shows media connections. Someone can be present without sending or receiving media. Listen only uses a media place even though it does not capture a device.

Use headphones when multiple devices are nearby. Each attendee should use their own account. Additional tabs share attendance, but one employee can have only one audio/video connection in the same meeting.

---

## 20 • Take part in a video call

After at least two people connect media, each sees remote tiles. **You** is your local preview. Other tiles show the person’s name, camera/microphone state and connection state.

![A three-person call through real browser peer connections. Green patterns are synthetic training cameras, not a special app feature.](manual-assets/20-live-call.png)

Confirm that another person can hear you and that their video moves. A participant’s name in the roster alone does not prove an audio/video connection.

The default room has **four media places, including you**. People may remain in attendance while waiting for a media place. This version is designed for small groups; larger conferences require a different media-server design.

There is no meeting recording, screen-sharing or chat feature in this version. The application does not save the audio/video stream to the database.

---

## 21 • Media controls, permission problems and reconnects

![These controls affect your media. Leaving the room is a separate control below the call.](manual-assets/21-media-controls.png)

| Control/event | Effect on your call and attendance |
| --- | --- |
| Mute microphone / Turn microphone on | Stops/resumes outgoing microphone sound; attendance continues |
| Turn camera off / Turn camera on | Releases/reacquires the camera; attendance continues |
| Listen only → microphone/camera buttons | Lets you request devices later, with permission |
| Disconnect audio/video | Closes media and releases devices; you remain in the room for attendance |
| Retry connections | Requests another attempt to reconnect media peers |
| Play audio/video | Appears when browser autoplay is blocked; click to allow playback |
| Room signaling reconnect | Media stops. After the room reconnects, explicitly connect audio/video again. |
| Leaving/navigating away/meeting ending | Stops local devices and closes peer connections |

**If you hear an echo:** use headphones, mute an unnecessary microphone, or close a duplicate nearby call. **If the camera is busy:** close the other app using it and retry. **If the connection still fails:** check both people have joined media, not just attendance.

The browser makes limited automatic ICE retries; Retry connections cannot create a missing TURN server. After a sleeping device or prolonged interruption, the room lease may expire. Rejoin, then reconnect media explicitly. Devices do not silently reopen after rejoining.

---

## 22 • Leave your room or end it for everyone

**Leave room** is for one person. It closes that person’s current visit when their final tab leaves. They can return while the meeting is Active, creating another visit.

**End meeting for everyone** is a host/owner action. It completes the occurrence, closes open attendance and tells connected clients to release their devices.

![The host must confirm a meeting-wide end. Keep meeting open cancels this confirmation.](manual-assets/22-end.png)

1. Choose **End meeting for everyone** when the discussion is finished.
2. Choose **Confirm end for everyone**.
3. Wait for the completion message. Check that audio/video tiles disappear.
4. Choose **Review attendance**, or return to meeting details.

![After completion, the room offers the attendance review link.](manual-assets/23-ended.png)

Closing a tab or choosing Leave room does not complete the meeting for everyone. A completed meeting cannot be reopened. Leaving twice, or joining from several tabs, should not be used to create separate attendance for the same employee.

---

## 23 • Review the meeting’s attendance

Use **Meeting details → Review attendance**, or the link shown after the meeting ends. Administrators, owning Organizers and assigned Hosts/Co Hosts can review the full occurrence.

![Four people were assigned; three have attendance records and one has no record.](manual-assets/24a-attendance-totals.png)

| Total | Meaning |
| --- | --- |
| Currently assigned | People with current assignments in the scope you can review |
| With attendance records | People with at least one saved attendance record |
| Not recorded | Assigned people without a saved attendance record; not automatically absent |
| Open room visits | Visits that have not yet been closed in the saved snapshot |

Search by name/code, or filter by recorded, not recorded or needs review. Expand a record to see its visits, recorded times and closure reason.

![Mira left and rejoined, so two visits are retained. This short demonstration shows Under 1 min.](manual-assets/24b-attendance-visits.png)

Room duration adds the individual visits and excludes time away. Whole minutes are rounded after combining visits. Open visits count through the last verified heartbeat. Choose **Refresh attendance** to get a new snapshot; this page does not continuously update.

---

## 24 • Personal attendance and unusual records

Other assigned participants see **Your attendance**, with their own records and totals only.

![Mira’s personal review shows only her own two visits.](manual-assets/25-personal-attendance.png)

| Label/situation | How to interpret it |
| --- | --- |
| Meeting room | Attendance was recorded from saved room visit intervals |
| Manual record | Older/administrator-recorded attendance; no room visits are invented for it |
| Under 1 min | Recorded duration exists but is below one whole minute |
| Duration not recorded | The manual record has no saved duration; different from zero |
| Assignment removed / Inactive employee | History is retained for authorized reviewers even if current access changed |
| Needs review | Multiple records exist for one person; review with an administrator before relying on totals |

Recorded people may include former or unassigned attendees, so the recorded count can exceed the current assigned count. Room timestamps are UTC; historical manual timestamps are displayed as stored.

Attendees and hosts have read-only access. After End, the owner/admin can record a separate reviewed outcome (chapter 42). Original records remain intact. If access is removed, Refresh clears the old display. Choose **Attendance report & CSV** for reporting and downloads (chapter 43).

---

## 25 • Physical and hybrid meetings

| Mode | Schedule choices | Room behaviour |
| --- | --- | --- |
| Online | Online enabled Yes; location optional | Attendance plus eligible audio/video |
| Physical | Provide a physical location; normally online No | Attendance-only room with location |
| Hybrid | Provide a physical location and enable online attendance | Physical location plus eligible audio/video |

![A physical meeting shows its location and attendance controls without camera/microphone controls.](manual-assets/26-physical-room.png)

The lifecycle remains the same: generate, assign, start, join for attendance, end and review. The application does not automatically detect who is physically in a hall. A person must use the app’s room to create an automatic visit record.

If a physical attendee cannot use the app, assign them before the meeting. After End, the owner/admin can review their attendance with a reason and optional confirmed duration (chapter 42). This does not invent a room visit or a join/leave timestamp.

For hybrid calls, avoid several open speakers/microphones in one physical room. Use headphones or plan one suitable shared audio setup; the current app does not provide a conference-room device-management system.

---

## 26 • Reschedule or cancel before starting

**Owning Organizer or Administrator:** open the specific occurrence from the Dashboard or Recurrence list. These operations are unavailable once it is Active, Completed or Cancelled.

![Reschedule changes only the selected occurrence.](manual-assets/15-reschedule.png)

For **Reschedule**, enter the new local start/end times and optional location, then choose **Save new schedule**. Use the same intended time zone as the original plan. End must be after start. Check the details and activity history after saving.

![Cancellation requires a reason and confirmation.](manual-assets/16-cancel.png)

For **Cancel meeting**, enter a meaningful reason and choose **Confirm cancel**. The occurrence becomes Cancelled and retains its history. It cannot be restarted, and generation does not recreate it on the same intended date.

Rescheduling or cancelling an occurrence creates an app inbox notice for its previously invited, currently eligible participants. Rescheduling requires a revised invitation before collecting responses. New notices also enter the email queue; Pickup mode captures them locally (chapter 47). Editing a series schedule does not move existing occurrences.

---

## 27 • How the project works behind the screens

You do not need to know the code to use the app, but this explains why three local services are running.

![Planning and attendance use the API/database. SignalR coordinates the room. Browser media follows its own WebRTC route.](manual-assets/architecture.svg)

| Part | Plain-language job |
| --- | --- |
| Angular | Shows forms and buttons; sends requests; displays the server’s result |
| ASP.NET API | Checks who you are, validates choices and allowed status changes, then reads/writes data |
| PostgreSQL | Keeps accounts, plans, occurrences, assignments, activity and attendance after you close the browser |
| SignalR | Keeps room presence updated and passes connection-negotiation messages between authorized peers |
| WebRTC | Connects browsers for actual audio/video; controls capture, peer connections and media transport |
| TURN | Relays media when direct connections cannot pass through the networks; needs a reachable service |

The Angular app uses `/api` and `/callHub` on its own origin. In development, its proxy forwards those requests to the local API. SignalR carries room/signaling messages; the API is not the normal audio/video stream path. A working API or participant roster alone does not prove a call works.

---

## 28 • What gets saved, and how time is handled

| Action | Durable result |
| --- | --- |
| Save series / schedule / recurrence | Planning records and applicable audit fields |
| Generate | Individual MeetingOccurrence rows for intended dates |
| Assign someone | One participant record linked to that occurrence and employee |
| Start | Active status, actual start clock and lifecycle activity |
| Join / leave / rejoin | Attendance plus separate visit intervals |
| End | Completed status, actual end clock, closed attendance and activity |
| Remove participant | Inactive assignment with retained historical attendance |
| Disconnect audio/video | Releases media resources; attendance continues while still in the room |

**Planning clocks:** schedule time zones are stored, but generated occurrence timestamps are local clock values without a time-zone snapshot. Keep the original intended zone in mind when rescheduling. The UI does not offer a complete per-viewer international time-zone conversion workflow.

**Recorded clocks:** new actual start/end, activity and room attendance use UTC. For example, 09:30 in Asia/Kolkata corresponds to 04:00 UTC. Older manual clocks are shown as saved rather than silently converted.

**Attendance example:** join at 09:00, leave at 09:05, return at 09:15, leave at 09:20. Total room participation is **10 minutes**; the ten minutes away are excluded. Media mute or camera-off time still counts if you remained in the room.

The app does not save audio/video recordings. PostgreSQL data should be backed up separately; a collection of screenshots or the Angular build is not a database backup.

---

## 29 • Common questions and user troubleshooting

| Question/problem | What to do |
| --- | --- |
| I saved a meeting but the Dashboard is empty. | A series/schedule is only a plan. Open Recurrence and generate the occurrence; also clear Dashboard filters. |
| I cannot see Meeting Series or Schedules. | Check your workspace role. Employees primarily see assigned meetings. |
| I cannot see a particular meeting. | Ask the organizer to confirm the correct employee is actively assigned to that occurrence. |
| The participant was added but cannot sign in. | Assignment and account access are separate. The administrator must provision/enable the employee’s account. |
| Where is the invitation email? | Open Inbox in the app. The organizer must publish an invitation first; check Email delivery for local capture or SMTP status (chapter 47). |
| Join room is disabled. | The occurrence must be Active. Ask the host to Start, then refresh. |
| I joined but nobody can hear me. | Join records attendance. Also choose a media option and check your microphone state/permission. |
| I see a person but no moving video. | They may be attendance-only, listen-only or camera-off. Confirm both media connections. |
| I cannot hear a connected caller. | Check their mute state, your output volume and any Play audio/video button. |
| Already connected in another tab. | Disconnect media in that other tab before connecting here. |
| I left and came back; my camera is off. | Expected: choose audio/video again explicitly after rejoining. |
| My attendance says Not recorded. | No dedicated attendance record exists. A participant assignment or roster status alone does not create a room visit. |
| The meeting is Completed. How do I restart it? | You cannot. Plan/generate another occurrence. |
| Where are minutes, action items or recording? | Open Meeting details → View minutes / View action items (chapters 36–37). Recording is not available yet. |

---

## 30 • Administrator and developer troubleshooting

| Symptom | Check |
| --- | --- |
| App cannot connect / login will not load | PostgreSQL and API are running; Angular proxy targets port 7003; API errors and local certificate trust |
| New Review attendance link fails | Rebuild/restart the API so the new review endpoint is loaded, then refresh the browser |
| Employee missing from account picker | Open Employees; create or restore their record. If a login already exists, use Manage login instead. |
| Type/mode/role/status picker is empty | Required active master records exist; the UI does not provide complete master-data administration |
| Recurrence cannot be configured | Series is active, Recurring is Yes, type allows repeats, and only one intended rule remains |
| Generate is disabled | Select the series and active schedule; finish/cancel open edits; supply a valid rule for recurring series |
| Changed schedule seems ignored | Existing occurrences are preserved. Use occurrence Reschedule for an existing meeting. |
| Audio/video unexpectedly disabled | Check Online/Hybrid mode and online-enabled flags on every schedule in the series, including inactive schedules |
| Works locally but not between networks | Public TURN, DNS, TLS and firewall/NAT reachability need deployment and verification |
| Account rejects correct credentials | Check disabled/inactive status, temporary-password onboarding and temporary lockout; administrator reset is available |
| Error after another user acted | Refresh; the server may have rejected a stale lifecycle or roster operation |
| Duplicate attendance / manual-record conflict | Review stored history with an administrator; do not overwrite room visits to force entry |

The occurrence schema does not retain its originating schedule. The current media check therefore blocks a series if any of its schedules disables online media, including inactive schedules. Keep planning consistent; resolving old conflicting data can require developer review.

After repeated incorrect passwords, a temporary lockout can apply. Avoid repeated guessing. Do not share setup keys, passwords or database connection secrets when reporting errors.

---

## 31 • A practice exercise for a new person

Use a designated training series and consenting test accounts. The fictional accounts in this manual are not installed in your real database.

1. **Administrator:** confirm active employee records and provide an Organizer account plus two Employee accounts. Have everyone change temporary passwords.
2. **Organizer:** create “Training safety briefing,” Online, Recurring No, Active Yes.
3. Save tomorrow’s schedule with a 30-minute duration, a clear time zone and online attendance Yes.
4. Open Recurrence and choose **Generate one occurrence**. Confirm that it appears on the Dashboard.
5. Open its participant page. Assign one Employee as Host and the other as Participant. Optionally assign yourself as Co Host.
6. **Host:** sign in in a separate browser profile and open the occurrence. Start it and open the room.
7. **Participant:** sign in in another profile, open the same occurrence and Join room. First choose Listen only; notice that joining alone did not start a microphone.
8. Connect camera/microphone on two profiles. Use headphones. Confirm real remote sound and moving video; test mute and camera off/on.
9. Have the participant Leave room and rejoin. Confirm a second visit and that devices stayed off until explicitly reconnected.
10. **Host:** End meeting for everyone and confirm it. All clients should stop media.
11. **Organizer/Host:** open Review attendance and expand the participant’s visits. **Participant:** open the same review and confirm only personal records are visible.
12. **Organizer:** open View minutes, save the summary and decisions, then approve and finalize. **Participant:** open View minutes to read the published outcome.
13. **Organizer:** assign an action to the participant with a due date. **Assignee:** use Start work, then Complete action with a completion note.

**You understand the main flow when:** you can explain why a schedule needs generation, why assignment differs from account access, why Join differs from Connect media, and why Leave differs from End for everyone.

For several accounts on one computer, use separate browser profiles or separate browsers. Two ordinary tabs share the same cookie login. Several private windows of one browser may also share a private session.

---

## 32 • Local use, internet calls and the next phases

The current environment is local. The WebRTC implementation has been tested with separate Chrome profiles using synthetic devices, including real media over local TURN UDP and TCP relays. That does not establish that every physical device or remote network will work.

For public use, the project still needs a real server/domain, HTTPS, matching API/origin/proxy configuration, a reachable TURN service, certificate and firewall/NAT setup, and a two-device call across separate networks. An ordinary HTTP reverse proxy does not relay TURN UDP media.

**Current media limits:** four participants by default; configurable within two to six; full-mesh peer connections; one API instance owns live room state. Screen sharing, chat and input-device selection are available. Recording and production multi-instance coordination remain future work.

| Next application phase | Intended result |
| --- | --- |
| Advanced review/approval | Multi-step approvals; attendance outcomes and minutes already have one-step approval with retained history |
| Email delivery | Configure a delivery provider; app inbox and manual/automatic reminders already work |
| Larger conferences / integration | SFU media architecture and incident-system integration remain future work |

The five-feature batch is described in chapters 44-49. Public deployment and the later phases above still require additional work.

See the project’s `deployment/coturn/README.md` for the public relay runbook and `docs/WebRTC_Explained_Simply.pdf` for a deeper explanation of the call technology.

---

## 33 • Developer reference and verification

This chapter is optional for ordinary meeting users.

| Location | Purpose |
| --- | --- |
| CorporateSafetyMeeting.Web/CorporateSafetyMeeting.Web | Angular project; run npm commands here |
| CorporateSafetyMeeting.API/CorporateSafetyMeeting.API | API project, controllers, services, DTOs, auth and SignalR |
| Corporate_Safety_Conference_Project_Master_Prompt.md | Original project scope at the project root; this manual distinguishes that plan from the currently implemented screens |
| src/app/features/meetings | Planning, details, agenda, room, attendance, minutes and action-item screens |
| src/app/features/participants | Occurrence participant management |
| src/app/features/auth | Setup/sign-in, personal account and account administration |
| API/Database/*.sql | Idempotent additions for accounts and room records; not a complete empty-database rebuild |
| CSMDB.backup at project root | Supplied PostgreSQL backup; inspect and restore only into a deliberately chosen database |
| docs/manual-assets | Captured training screenshots and workflow diagrams used in this manual |

Common verification commands, from the Web folder:

```powershell
npm.cmd test -- --watch=false
npm.cmd run test:api
npm.cmd run test:attendance
npm.cmd run test:webrtc
npm.cmd run build
```

Browser checks require Angular at port 4200. The API/browser harness reads the existing schema, creates a uniquely named disposable database, uses a separate API process, and removes that database afterward. It does not create its demonstration records in the normal application database.

`npm.cmd run db:update` applies account, room and invitation additions to the configured database. It is developer maintenance, not daily startup. It preserves existing records and does not create all base employee/master/meeting tables. Use the intended database and a suitable backup.

---

## 34 • Quick checklists and glossary

### Before the meeting

- The correct series and schedule exist, and the occurrence was generated.
- Date, clock time, time zone, location and mode are understood.
- Attendees have their own enabled accounts and assignments for this occurrence.
- Agenda topics, presenters and estimates have been reviewed before Start; see chapter 35.
- At least one appropriate person can Start/End. The required people know the time and app address.
- Online media settings, headphones and browser permissions are ready.

### After the meeting

- The host ended it for everyone and the status is Completed.
- Devices stopped and attendance visits closed.
- Review attendance, including repeat visits and unrecorded people.
- Save the meeting summary and decisions, then approve and finalize minutes; see chapter 36.
- Assign follow-up actions and review overdue work; see chapter 37. Tell owners about assignments through your normal communication channel.

| Term | Meaning |
| --- | --- |
| API | The server that checks actions and works with the database |
| UTC | The common clock used for newly recorded room/activity timestamps |
| SignalR | The live message connection for room events and WebRTC signaling |
| WebRTC | Browser technology that carries real audio and video |
| ICE | The process of finding a usable media network route |
| TURN | A relay used when browsers cannot communicate directly |
| Visit / interval | One continuous attendance period between joining and leaving |
| Snapshot | The state captured by the last attendance review request |

**Remember the order:** account access → series → schedule → generate → assign → invite → start → join → connect media → end → review.

This manual was checked against source and isolated browser workflows, including attendance corrections, on 24 November 2026. Planned features are explicitly identified.

---

## 35 • Plan and review the meeting agenda

Open a dated meeting, then choose **View agenda**. Administrators and the series owner can plan an unstarted **Draft** or **Scheduled** meeting in an active series. Assigned attendees can read the active topics.

![An ordered discussion plan with presenters, estimates and shared notes.](manual-assets/28-agenda.png)

1. Choose **Add topic**. Enter a title and position; optionally add a presenter, estimated minutes, discussion outline and shared notes. Choose **Save topic**.
2. Add the remaining topics. Use **Move up / Move down** to change their order, or edit a topic into an unused position. Clear any search before reordering.
3. Compare the estimated discussion time with the meeting time. Missing estimates are identified separately. An overrun notice helps you shorten the plan or reschedule.
4. To remove a topic, choose **Remove topic**, enter a reason and confirm. Organizers can use **Removed → Restore topic** to recover the same record. If its position was reused, restoration places it after the current topics.

**Presenters still need participant assignments.** Selecting an employee here does not grant access to the meeting or create a login. Descriptions and shared notes are visible to attendees.

**After Start, planning is read-only.** Hosts and meeting managers can track discussion status (chapter 41). During a call, **Agenda (new tab)** leaves the room open. Completed/cancelled meetings retain their agenda.

**If another person saves first:** your draft remains visible, but further changes are blocked. Copy any text you want to keep, close the editor, refresh the agenda and apply the change to the latest version.

New topics use **Pending**. Start a topic before marking it Completed. Ending a meeting preserves unfinished statuses. Use **View minutes** for formal outcomes and **View action items** for assigned work; see chapters 36–37.

---

## 36 • Record minutes and decisions

Open **Meeting details → View minutes**. The series owner and administrators can prepare a private draft while the meeting is **Active** or **Completed**. A Host role alone does not grant editing rights.

![Finalized minutes showing the discussion, decisions and recorded approver.](manual-assets/29-minutes.png)

1. Choose **Create draft**. Enter a **Summary**, **Discussion**, **Decisions** and **Conclusion**, then **Save draft**. At least one section is needed to save; each allows 20,000 characters. Use **Edit draft** to continue later. Saving is manual.
2. During a call, **Minutes (new tab)** leaves the room open. Drafts are private to the organizer and administrators; attendees cannot read them.
3. After the host ends the meeting, save a summary and decisions. If there were no decisions, say so explicitly. Choose **Approve and finalize**, check that you reviewed the saved revision, then **Confirm finalization**. The owner or administrator may approve their own draft in this one-step workflow.
4. Assigned attendees can now read the finalized record. Editing is locked; the preparer, approver, timestamps and revision number are recorded. Approval does not send a notification.

**Correcting an approved record:** an administrator chooses **Reopen for revision**, gives a reason and confirms. Attendees cannot see the reopened draft until it is approved again. The previous approval and text remain in **View revision history → View revision → Record before this change**. History loads 20 events at a time; use **Load older revisions** for more. Closed meetings are read-only.

**If another save wins:** copy any unsaved text, close the editor and refresh before retrying. Minutes cannot be deleted. Revision history is read-only and visible only to the owner and administrators; older records may predate history tracking.

---

## 37 • Track follow-up actions

Open **Meeting details → View action items**. The series owner and administrators manage actions for **Active** or **Completed** meetings. Assigned attendees can read them; an assignee can start and complete their own work. A Host role alone does not grant action management.

![Action cards show the work, owner, due date, priority, topic and available controls.](manual-assets/30-actions.png)

1. Choose **Assign action**. Enter the **Work to do**, **Owner**, **Due date**, **Priority** and optional agenda topic, then **Save action**. Owners must be active participants; they need a login to update progress personally.
2. The assignee uses **Show → Assigned to me**, then **Start work → Confirm start**. The action moves from **Open** to **In Progress**. The organizer/admin can also record progress.
3. Choose **Complete action**, describe the result and **Confirm complete**. Direct Open → Completed is allowed. Completion records the person and UTC time, and locks editing. Follow-up can continue after the meeting ends.
4. Managers use **Edit action** to change unfinished work, owners, dates or priorities. **Cancel action** and **Reopen action** require a reason. Reopening returns a completed/cancelled record to Open; earlier closure details remain in history. Actions are retained, not deleted.

**Overdue is a warning, not a workflow status.** An unfinished action becomes overdue on the UTC day after its due date. Past dates are allowed for historical work. Use search, status/overdue filters and **Refresh actions**; totals cover the whole meeting, even when filtered.

**History and corrections:** managers choose **View history → View saved change** for the before/after record and note. Use **Load older changes** for more than 20 events. If a save conflicts, copy unsaved text, close and refresh. Inactive or removed owners must be reassigned before progress continues. Closed/cancelled meetings are read-only.

**Actions (new tab)** keeps a call open. Enter actions separately from minutes. Action assignments do not send messages; tell the owner about the work. Meeting invitations/reminders are separate (chapters 38–39).

---

## 38 • Publish invitations and reminders

The series owner or administrator opens **Meeting details → Manage invitations** for a future, unstarted **Scheduled** meeting in an active series. This delivers messages inside SafetyMeet and queues email. Local Pickup mode captures email without sending it externally (chapter 47).

![Review the meeting time, confirmed zone and recipients before publishing.](manual-assets/31-invitations.png)

1. Assign employees to the occurrence first. Recipients need active employee and participant-role records and an enabled login. A person without a login is shown but cannot be selected; an administrator can create their account.
2. Confirm **Meeting time zone**. Initially the form suggests your browser's zone, not a guaranteed meeting zone. Enter joining instructions and select recipients, then **Preview invitation**. Review both the local meeting time and its UTC equivalent.
3. Check **I checked the meeting time, time zone and recipients**, then **Publish to inboxes**. Publication creates an immutable revision and a Pending response for each newly invited recipient.
4. Review **Publication & responses**. Published means stored in the app inbox. Opened is a read receipt, not acceptance. The attendee chooses Accepted, Tentative or Declined from their own Inbox.

**Duplicate protection:** publishing unchanged content adds only recipients missing that revision; it does not reset existing responses. Changed details create a new revision, so select everyone who needs the update. Previous messages remain historical. If the preview changed, review a fresh preview before publishing.

**Manual reminders:** choose **Publish reminders → Confirm reminders**. This covers enabled recipients of the current invitation, excluding declined responses. Each recipient receives at most one reminder per revision per UTC day, before the scheduled start. Reminders do not reset responses.

**Changes:** reschedule/cancel notices are automatic for previously invited, eligible participants. After rescheduling, publish a revised invitation; old messages cannot receive responses. Automatic reminders are optional (chapter 40); email status and local captures are available (chapter 47).

---

## 39 • Read your inbox and respond

Choose **Inbox** in the sidebar and **Refresh inbox**. Each person sees only their own invitations, manual/automatic reminders and meeting-change notices. Two people on one computer need separate browser profiles to keep their logins separate.

![An attendee reviews the invitation and records an Accepted response.](manual-assets/32-inbox.png)

1. Choose **Open message**. Opening records the time and removes the Unopened indicator. It does not accept the invitation.
2. Check the title, meeting date/time, confirmed time zone, location and joining instructions. UTC times are also displayed for comparison.
3. Choose **Accept invitation**, **Mark tentative** or **Decline invitation**. The organizer sees your response and its timestamp. You can change it while the invitation is current and the meeting has not started or passed its scheduled start.
4. Choose **Open meeting details**. When the host starts an eligible meeting, open the room and choose **Join room**, then connect media separately. An invitation response does not start a call or turn on devices.

**Declining keeps your participant assignment.** Ask the organizer to remove it if you should no longer have access. Removal hides messages for that assignment; retained records are not deleted.

**A changed or cancelled meeting:** the notice retains the original invitation. Open meeting details for the current plan. Wait for a revised invitation after rescheduling; cancelled or outdated invitations cannot be answered. A new revision starts a new response request.

**Refresh and pagination:** messages load 20 at a time. Choose **Load older messages** for more. The unopened count covers loaded messages, and new messages appear after Refresh. If another browser changed your response, reopen the message before retrying. Email follows the configured delivery mode (chapter 47). Push alerts remain future work; organizers can schedule app reminders (chapter 40).

---

## 40 • Schedule an automatic reminder

The organizer or administrator opens **Meeting details → Manage invitations → Automatic reminder**. Publish a current invitation first. Automatic delivery is optional: publishing alone does not schedule it.

![Choose a reminder time and review the saved schedule and its result.](manual-assets/33-automatic-reminders.png)

1. Enter **Minutes before meeting**: 15 for fifteen minutes, 60 for an hour or 1,440 for a day. The allowed range is 1–10,080 minutes. The reminder time must still be in the future.
2. Check the displayed **Reminder time (UTC)** against the invitation's confirmed meeting time. Select **I checked the reminder time and want automatic delivery**, then **Schedule automatic reminder**.
3. **Recent automatic reminders** shows Scheduled, Cancelled, Delivered or Skipped. Use **Refresh invitations** for updates; the list shows the latest 20 schedules. Delivered means saved to app inboxes, not opened or accepted.
4. While Scheduled, change the minutes, review and **Update automatic reminder**, or **Cancel automatic reminder → Confirm cancel reminder**. A cancelled reminder can be scheduled again for the same current revision. Delivered/skipped reminders cannot run again.

**Keep the API running.** It normally checks about every 30 seconds. The schedule survives restarts: an overdue reminder is delivered only if the meeting has not started or passed its scheduled start. Closing the browser does not stop the worker.

**Eligibility is checked when due.** Changed, replaced, cancelled, started or inactive meetings are skipped, as are schedules whose manager lost active planning access. Declined, removed or unavailable recipients are excluded. The result explains why nothing was delivered. After changing a meeting, publish a revised invitation and schedule its reminder again.

**One automatic reminder per revision.** Automatic delivery preserves responses and read receipts. Manual reminders are separate, so using both can create two messages. Attendees choose **Refresh inbox** to see new messages. New reminders also enter the email queue (chapter 47). Push alerts remain future work.

---

## 41 • Track topics during the meeting

After **Start meeting**, open **View agenda**, or use **Agenda (new tab)** from the room to keep your call open. The Host, Co Host, series owner and administrator can record progress. Other attendees can read statuses and history.

![A completed topic and the current discussion, with controls for authorized meeting leaders.](manual-assets/34-agenda-progress.png)

1. Choose **Start topic → Confirm progress**. Pending becomes **In Progress**. Only one topic can be in progress; finish, skip or defer it before starting another.
2. Choose **Complete topic → Confirm progress** after covering it. A short note is optional for starting/completing. The completed counter excludes removed, skipped and deferred topics.
3. Use **Skip topic** when it will not be covered, or **Defer topic** when it needs later discussion. Enter a reason and confirm. Both are available for Pending or In Progress topics.
4. To revisit a Completed, Skipped or Deferred topic, choose **Reopen topic**, give a reason and confirm. It returns to Pending; choose Start topic separately when ready.

**Notes are shared.** Each topic's **Discussion history** records the old/new status, person, UTC time and note. Attendees can read it; **Load older discussion changes** retrieves another 20 events. Historical statuses may predate tracking. Record formal decisions in Minutes and follow-up work in Action items; progress does not create these automatically.

**Refresh when working together.** Changes appear after **Refresh agenda**. If someone saves first or ends the meeting, your conflicting note stays visible for copying. Choose **Keep current status**, refresh and review the latest state before retrying.

**End preserves the record.** Progress becomes read-only when the meeting ends; a topic left In Progress stays that way. Review unfinished topics before End. A Host cannot use these controls to edit titles, presenters, ordering or planning notes. Selecting a presenter alone grants no discussion permission.

---

## 42 • Review and correct attendance

The series owner or administrator opens **Meeting details → Review attendance** after the meeting becomes **Completed**. Hosts/Co Hosts may read everyone’s records; other attendees see only their own. Closed meetings are read-only.

![A reviewed outcome is displayed above the original room visit evidence.](manual-assets/35-attendance-corrections.png)

1. Find the person and expand their original records. Check each room visit, any duplicate records and other evidence such as an in-person attendance sheet.
2. Choose **Review attendance** (or **Review again**). Select **Present**, **Late**, **Absent** or **Excused**. Present/Late may include confirmed whole minutes, from zero up to the actual meeting length. Leave minutes empty when unknown; Absent/Excused have no duration.
3. Enter **Reason and evidence** (up to 500 characters). The person and authorized meeting reviewers can read it. Check the confirmation box, then **Save reviewed attendance**. Saving approves this outcome in one step.
4. The reviewed outcome appears above the original evidence. **Review history** shows each revision, reviewer, UTC time and reason; **Earlier reviews** loads another 20 entries.

**Keep evidence intact.** Reviews never alter room visits, join/leave times or original statuses. A missing original record does not mean absent: a review can confirm physical attendance without inventing a room visit. The four totals still describe original records; the separate reviewed count excludes withdrawn or changed-evidence outcomes. Duplicate records remain visible.

**Correct a review:** choose **Review again** to save a new revision, or **Withdraw outcome**, give a reason, confirm and save. Withdrawal retains history and removes approval; review again when ready. There is no delete operation.

**Working together:** if another review or the evidence changed, Refresh and inspect the latest records before retrying. Changed evidence is flagged even after approval. Reviews remain unavailable while room visits are open.

---

## 43 • Read and export attendance reports

Open **Meeting details → Review attendance → Attendance report & CSV**. Organizers, administrators and assigned Hosts/Co Hosts see the meeting scope. Other attendees see only their own report and downloads.

![Choose a people summary, all original records or individual room visits.](manual-assets/36-attendance-report.png)

1. Check the meeting title, status, scope and snapshot time. **Refresh report** loads current data. A provisional snapshot means the meeting is not Completed/Closed or some room visits remain open.
2. Compare **Original statuses** with **Reviewed statuses**. Original totals count records, including duplicates. Reviewed totals count people with a current approved outcome and unchanged evidence; withdrawn outcomes are excluded. These are separate measures, so they may differ.
3. Search by name/code or filter **People and outcomes** to inspect duplicates, open visits or changed evidence. Missing attendance is not automatically absent. Duplicate original durations are not added together.
4. Choose a CSV button. The browser downloads a spreadsheet file with fresh data. **Preview filters do not limit exports**: each file includes your full permitted scope at download time.

| Download | What one row represents |
| --- | --- |
| People CSV | One person, with original evidence counts and separate review state, last outcome, reviewer, reason and UTC time |
| Original records CSV | One saved attendance record; duplicates stay as separate rows |
| Room visits CSV | One visit, with joined/left/last-verified UTC times, recorded seconds and closure reason |

**Read the columns carefully.** Only Review usable = Yes represents a current reviewed outcome. Previous values remain visible for withdrawn or changed-evidence reviews. Blank duration means unknown or not applicable; zero is a recorded value below one whole minute. Room minutes combine visits; manual times/durations remain as stored.

**Working with files:** open the UTF-8 CSV in your spreadsheet app. Formula-like text may include a protective leading apostrophe. Empty exports contain headings only. Downloads remain on your device; Refresh or download again for later changes. Exporting never updates attendance. Use Attendance review for corrections and full history.

---

## 44 • Download minutes and action reports

Open **Meeting details → Reports & downloads**. This report brings the agenda, available minutes and action items together. Employee attendance has its own report.

![The meeting report has print, offline document and action spreadsheet options.](manual-assets/37-meeting-report.png)

1. Read the scope and snapshot time. Organizers can see private draft minutes; other attendees see minutes only after finalization.
2. **Print / save PDF** refreshes the report before opening your browser's print dialog. Choose **Save as PDF** as the printer to keep a PDF.
3. **Download summary** saves a standalone HTML document. **Download minutes** saves the available minutes as HTML. Open either file in a browser without signing in, then print if needed.
4. **Export actions CSV** downloads all actions you are allowed to view for this meeting, including their owners, due dates and current statuses.

**Drafts remain drafts.** Exporting does not approve minutes or complete an action. Draft/provisional labels remain in the report. Download again when the meeting changes.

Keep exported files private: they are independent copies on your computer. The server rechecks your permissions for each download. CSV text that resembles a spreadsheet formula is protected with a leading apostrophe.

---

## 45 • Share your screen, choose devices and chat

Join an active Online or Hybrid meeting, then connect your camera/microphone, audio only or listen only.

![Screen sharing replaces the presenter's camera tile while the call continues.](manual-assets/38-screen-sharing.png)

1. Select **Share screen** and choose the screen, window or tab in the browser chooser. Only the selected surface is shared. Your microphone continues; computer/tab audio is not shared.
2. Choose **Stop sharing**, or stop sharing from the browser's own control. Your camera stays off until you choose **Turn camera on**.
3. Expand **Camera & microphone settings**. Refresh the device list and choose another input. Device names may appear only after permission is granted. Choosing a device does not automatically unmute you or turn on an off camera.
4. Type in **Meeting chat → Send message**. Everyone currently in this room, including guests, can read it. Messages are plain text.

**Chat is temporary.** The last 100 messages remain while the room is occupied. They clear when everyone leaves or the API restarts. Record decisions in Minutes. Messages are limited to 2,000 characters and 20 per minute per person.

A full audio/video room still allows attendance and chat. The default capacity is four media callers, including guests. Recording, background effects and large conference rooms are not included.

---

## 46 • Use the Insights page

Organizers and administrators choose **Insights** in the navigation. Organizers see meetings in series they own; administrators see all meetings.

![Filter meeting activity and follow the action and minutes queues.](manual-assets/39-insights.png)

1. Choose the inclusive **From** and **To** dates, then optionally a series department and meeting type. Select **Apply filters**. The date range can cover up to 367 calendar days.
2. Read meeting status totals and monthly attendance coverage for Completed/Closed meetings.
3. Follow an overdue action link to check its owner, due date and progress. Open and In Progress actions with a due date before today in UTC are overdue.
4. Use the minutes queue to open a completed meeting that needs preparation or approval. “Ready for approval review” means summary and decision text exist; a person still needs to review and finalize them.

**Understand coverage.** It counts assigned people with an original attendance record for each completed meeting. Duplicate records count once per person per meeting. A missing record does not mean the person was absent. Reviewed attendance outcomes and guest visits are separate.

Filters apply to all summaries and queues. Each queue shows its oldest 200 entries, with the full count shown. This page supports follow-up; it does not change records or approve minutes automatically.

---

## 47 • Check email invitations and reminders

Publish employee invitations or reminders as usual. New messages also enter the email queue. Open **Meeting details → Email delivery**, or use the link on Invitations.

![Local capture lets you inspect a message without sending external email.](manual-assets/40-email-delivery.png)

| Status | Meaning |
| --- | --- |
| Pending | Waiting for the background worker or a retry |
| Captured locally | Saved on this computer; no external email was sent |
| SMTP accepted | A configured SMTP provider accepted it; inbox arrival is not confirmed |
| Skipped | Recipient access/address or the meeting notice is no longer valid |
| Failed | Automatic attempts failed; the organizer can retry after configuration is fixed |

1. Choose **Refresh deliveries** to see the latest 100 jobs. The API must be running.
2. Choose **View message** to inspect its recipient, subject and text.
3. For a Failed item, fix the mail configuration and use **Retry delivery**.

**Local testing is ready.** The local API uses Pickup mode. It saves one RFC email file per delivery under the API's private `.local/mail/` folder. Existing inbox history is not resent. Newly published invitations, manual/automatic reminders and employee reschedule/cancellation notices enter this queue.

Guest invitations also queue a private link email. Local captures do not reach a guest's inbox: copy the invitation link to your second test browser. A real provider, sender address and credentials must be configured before public email use.

---

## 48 • Invite and manage external guests

The series owner or administrator opens **Meeting details → External guests** for a Scheduled or Active meeting. Guests do not need employee accounts or entries in Participants.

![Guest invitations show expiry, current access and recorded visits.](manual-assets/41-external-guests.png)

1. Enter a guest name, email and link lifetime from 1 to 168 hours. Choose **Create guest invitation**.
2. Copy the private link shown once. An invitation email is queued too; in local mode it is captured only.
3. Share the link with the intended person. Anyone holding it can enter under the name you supplied; email ownership is not verified.
4. Use **Replace link → Confirm replacement** when someone needs a fresh link. This invalidates the previous link and sessions, including an active call.
5. Use **Revoke access → Confirm revoke** to end access without making a replacement.

**Visits are retained here.** Refresh and expand a guest's recorded visits. Rejoining creates another visit; multiple tabs share an open visit until the last tab leaves. Open visits count only to the last verified heartbeat. Guest visits do not appear as employee attendance records or reviewed attendance outcomes.

Only the invited room is available. Guests cannot browse employee records, meeting lists, agenda, minutes or reports, and cannot start or end meetings. Guest media counts toward the same call capacity.

---

## 49 • Join as a guest: a simple local exercise

Use your usual organizer browser plus a separate browser profile or private window for the guest.

![The guest lobby opens a single meeting without employee sign-in.](manual-assets/42-guest-lobby.png)

1. In the organizer browser, create an external guest invitation and copy its link.
2. In the second browser, open the link and select **Open my invitation**. The link is single-use. The secret disappears from the address bar and the browser receives a private guest session.
3. If the meeting is Scheduled, wait for the host to start it, then select **Refresh meeting**.
4. Choose **Join room**, then **Connect camera & mic**, **Audio only** or **Listen only**. Joining the room alone leaves your devices off.
5. Have an employee join the same room and connect media. Try chat and screen sharing. Use headphones to avoid feedback.
6. **Leave room** stops media and saves the visit. You may rejoin while the guest session and meeting remain valid. **End guest session** signs this browser out of guest access.

A guest session lasts up to eight hours, within the invitation expiry. Closing a private window, ending the session, expiry, replacement or revocation may require a new link. Reusing an already opened link in a different browser will fail.

**Local address limitation:** localhost links work only on this computer. Testing across devices or the internet needs a reachable HTTPS app/API and suitable TURN configuration. Browser tests use synthetic devices; also test your actual camera, microphone and intended browsers.

---

## 50 • Facility chat: the overall flow

Facility Chat is a permanent workplace conversation area. It works independently of meetings: you do not need to start a meeting or join a video call.

![Set up the workplace, assign people and roles, then talk in authorized channels.](manual-assets/facility-chat-flow.svg)

1. An administrator creates **facility types** and a **facility tree**. Type names and depth are configurable.
2. The administrator assigns employees to facilities and defines chat roles.
3. A channel chooses its facility, whether to include descendants, and a default role for assigned employees.
4. Employees sign in with their ordinary accounts and choose **Chat**.
5. Every read, send, upload and moderation action checks current access. Messages are saved in PostgreSQL before a live update is sent.

**Example:** Organization → Manufacturing unit → North Plant → Safety department. A Safety employee can use the Safety discussion. A Unit announcement can include all departments below the unit. A manager gets broader access through a scoped role grant.

**Two kinds of chat:** Facility Chat is saved and searchable. Chat inside a live meeting room is temporary room conversation. Neither one requires you to create special rtc accounts.

---

## 51 • Build the facility structure and assign people

Sign in as an Administrator and open **Facilities & chat**.

![The administrator creates configurable types and facility branches.](manual-assets/43-facility-structure.png)

1. In **Structure**, choose **Add facility type**. Examples include Company, Unit, Plant, Area and Department; you may use different names.
2. Choose **Add facility**, enter a unique code and name, select a type and optionally a parent.
3. Open **People → Assign employee**. Choose the person and facility. An employee can have a primary assignment and additional assignments.
4. Alternatively, use **Review existing plant & department**. Review and tick each exact, unique match, then apply it. Ambiguous rows require manual assignment.

Primary assignment is a label; additional assignments also grant membership in matching channels. Using **People → Assign employee** to set a new primary keeps the previous assignment as additional. In **Employees → Edit**, changing Primary facility ends the previous primary by default; select **Keep previous facility as an additional assignment** if both are needed. Other additional assignments remain. Use **End assignment** to remove an additional assignment.

Before moving or archiving a branch, review the displayed impact: facilities, people, channels and role grants. Archiving hides the branch's channels while retaining history. Restore parents first, then children. Existing Plant and Department text on employee profiles is preserved.

---

## 52 • Decide who can chat where

Open **Roles** to create a chat role. Open **Channels** to create a discussion or announcement channel.

![Check a person's effective channel access before asking them to test.](manual-assets/44-facility-access.png)

| Setting | What it does |
| --- | --- |
| Role for assigned employees | Gives people assigned to the channel's facility their everyday permissions |
| Include descendants on a channel | Includes assigned people in every facility below it |
| Scoped role grant | Gives a selected employee a role at a facility, optionally below it too |
| Moderation rank | A moderator can restrict people below their own rank |
| Restriction | Overrides roles: Read only prevents posting; Suspended hides the channel |

Choose **Check a person's access** to see the result for a specific employee and channel. Administrator access to configuration does not automatically grant access to every conversation; use an appropriate chat role grant.

For a department discussion, allow Read, Send, Reply, Mention and React, with image and private-chat permissions if desired. For unit announcements, give ordinary members Read and Acknowledge; give designated publishers a scoped Publish announcements grant at that unit.

Existing application roles still control meeting planning and account administration. Chat roles are separate and do not change meeting Host or Co Host assignments.

---

## 53 • Send messages, images, mentions and replies

Choose **Chat**, then a channel. Your available channels follow your assignments and chat roles.

![Persistent team discussion with replies and image sharing.](manual-assets/45-facility-chat.png)

1. Type a message and choose **Send message**. Enter adds a new line.
2. Select a colleague in **Mention someone**, then choose **Add mention**. The tagged person receives an in-app notice.
3. Choose **Add image** to attach up to three still PNG, JPEG or WebP images, up to 10 MB each.
4. Choose **Reply** on a top-level message. **View thread** shows the original and its replies.
5. Use Search, Load older messages, reactions or pins. Your role determines which actions appear.

**Mentions & notices** contains recent mentions, replies and announcements. **Mark as read** explicitly clears unread messages through the latest loaded message; searching or opening a thread does not automatically mark the entire channel as read.

**People & tools → Open private chat** starts a two-person conversation when both people have private-chat permission in the source channel. Losing source access removes private-chat access too. For an uncertain network send, Retry send uses the same identifier to prevent duplicate messages.

---

## 54 • Send an announcement to a whole facility

A channel in Announcements mode requires Publish announcements permission for new posts. Include descendants when the announcement should reach the entire unit.

![Publishers review the audience and can request explicit acknowledgement.](manual-assets/46-facility-announcement.png)

1. Choose the announcement channel and write the update.
2. Optionally select **Ask for acknowledgement**.
3. Choose **Review audience** and inspect the people listed.
4. Choose **Send message**. If membership changed after review, review again before sending.
5. Recipients open the channel and choose **I acknowledge**. Publishers see the acknowledgement total.

Opening the message and marking it read do not acknowledge it. Acknowledgement means that the recipient deliberately clicked the button; it is not proof that a safety procedure was completed.

The audience count includes the sender, while the acknowledgement target excludes the sender. Recipients are recorded at publication. Later members can read available channel history, but are not retroactively added to an old acknowledgement request.

These notifications are inside the application. Facility Chat does not send email, browser push or mobile push. Keep emergency communications in your established emergency process.

---

## 55 • Moderate chat and understand access changes

Channel moderators open **People & tools**. Application administrators can also manage broader restrictions in **Facilities & chat → Channels**.

| Action | Use |
| --- | --- |
| Restrict someone → Read only | Stop new messages, images and reactions while preserving reading and acknowledgement |
| Restrict someone → Suspend access | Hide the channel and deny its content and image endpoints |
| Optional expiry | Automatically stop applying the restriction at the selected time |
| Report message | Send a reason for moderator review |
| Review report | Record a resolution, optionally removing the reported message |
| Remove restriction | Restore access allowed by current assignments and roles |

Restrictions may cover one channel, a facility branch or all chat. Only an application administrator can set facility/global restrictions. Channel moderators need a higher moderation rank than the target. You cannot restrict yourself or the protected workspace owner.

Removing a message hides its text and images from the conversation. An audit revision is retained; removal is not permanent erasure. Authors can edit or remove their own messages within 15 minutes when their role allows it. An announcement requesting acknowledgement cannot be edited after publication.

Private conversations are visible only to their participants. Reporting a private message shares that message's text with moderators of its source facility channel, not the rest of the private conversation.

---

## 56 • Test facility chat locally

Use separate browsers or profiles so each person has a separate login. Existing demo passwords remain in the private Demo_Logins.txt file.

1. Sign in as **daniel.host** in one browser and **priya.cohost** in another. Both are assigned to North Plant / Safety.
2. Open **Chat → Safety discussion** in each browser. Send a message, reply and share an image.
3. Sign in as **asha.organizer** to see her North Plant channels. She can moderate those channels and publish Manufacturing unit announcements.
4. Sign in as **mira.employee** to see the North Plant Operations discussion and announcements. She should not see the Safety discussion.
5. As **demo.admin**, open Facilities & chat and inspect assignments, scoped grants and the access preview.
6. Try a temporary restriction on a demo employee. Observe the other browser, then remove the restriction.

**Saved data:** messages, replies, mentions, receipts and configuration live in PostgreSQL. Images are private files under the API's .local/chat-images folder. Back up the database and image folder together.

**Local limits:** one API instance, small workplace use, 30 messages per minute per sender, 20 mentions per message, ten pinned messages per channel and the latest 100 notices. History loads 50 messages at a time. Live updates normally arrive within a few seconds, with a 15-second refresh fallback. Current readers can see earlier history.

PDF and Office documents with malware checks are available; see chapters 65–66. Reviewed retention cleanup is available in chapters 69–70. Public hosting, closed-app mobile push, scheduled message cleanup, personal-data erasure and multi-server scaling remain future work. Facility chat uses SignalR plus HTTP and PostgreSQL; audio/video still uses WebRTC.

---

## 57 • Give employees a shared facility

The same configurable facility tree now supports employees, meeting planning, participant choices and reports. Administrators define it in **Facilities & chat → Structure**; the application does not require fixed Company, Unit, Plant or Department levels.

![An administrator selects a primary facility while creating an employee.](manual-assets/50-facility-employee.png)

1. Open **Employees → Add employee** or edit an active employee.
2. Choose **Primary facility** from the complete paths. Select **Not assigned** to leave it empty.
3. Save. The employee keeps the same identity, login, meeting assignments and attendance.
4. To transfer someone, choose a different primary facility. The previous primary assignment ends by default; its history is retained.
5. Select **Keep previous facility as an additional assignment** only when membership in both places is needed. Other additional assignments remain.

Facility assignments can change chat access. Existing free-text Plant and Department labels are retained; they are not automatically rewritten or used as facility permissions. The directory's facility filter includes primary and additional assignments in child facilities. Login roles remain in Employee accounts.

---

## 58 • Select a facility when planning meetings

Open **Meeting series → Create Meeting** or **Edit**. An Organizer can edit their own series; an Administrator can edit all series.

![The series form chooses the facility for meetings created in the future.](manual-assets/51-facility-series.png)

Choose the full **Facility** path and save, then continue with schedule and generation as usual. A facility is optional. Newly generated or manually created occurrences copy the series facility, its full name path and its ancestor IDs.

**Example:** a meeting generated under North Plant / Safety keeps that recorded path even if Safety is later renamed or moved to a different plant. Editing the series facility affects only meetings created afterwards.

An archived branch can remain on an existing series, but new meetings cannot be created under it. Choose an active facility or clear the selection before generating more meetings. If another person edits the series or changes facility settings while you work, save may ask you to refresh and review your choice.

Choosing a facility does not add attendees, send invitations or grant meeting access. Follow the participant and invitation steps separately.

---

## 59 • Review facility links for older meetings

An Administrator opens **Facilities & chat → Meetings → Preview meeting mapping**. This screen is for existing series and occurrences that have no facility link.

![Review a suggested facility and explicitly choose whether to include existing meetings.](manual-assets/52-facility-mapping.png)

1. Read the series title and previous department text. A single name match is only a suggestion; repeated department names may be ambiguous.
2. Choose the intended full facility path and tick the row's **Review** checkbox.
3. Leave **Include existing meetings** unticked to link only the series for future generation. Tick it only after reviewing the listed number of older unlinked meetings.
4. Choose **Apply reviewed meeting mapping**. The result reports how many series and existing meetings were linked.

Older unlinked meetings receive the **current** facility path at the time of mapping. The application cannot reconstruct an unknown historical hierarchy. Already linked occurrences are never overwritten by this screen.

Changed previews are rejected without a partial mapping. Preview again after a conflict. This operation leaves participants, statuses, attendance, minutes and actions intact and records an administrator audit.

---

## 60 • Find participants by facility

An Organizer or Administrator opens **Participants**, selects the occurrence and chooses **Add participant**.

![The facility filter narrows employee choices; the person still needs an explicit meeting role and assignment.](manual-assets/53-facility-participants.png)

Use **Find people by facility** to narrow the employee list. It includes active people with a current primary or additional assignment in the selected facility or any child facility. Select **All employees** to remove the filter.

Choose one employee, their meeting role, invitation status and attendance requirement, then save. Repeat for other people and publish invitations when ready. This filter does not automatically add the whole department or unit.

Existing participants remain assigned when their facility changes. Filtering a draft does not remove anyone from the roster. Employees still need an active participant assignment to enter a meeting, regardless of their facility or chat role.

For a video test, select two ordinary employees, add them to the same online-enabled occurrence, start it and sign in using separate browsers. Each person chooses **Join room**, then their camera/microphone option.

---

## 61 • Read facility reports and check the result

Open **Insights** as an Organizer or Administrator. Choose a **Recorded facility**, a date range and **Apply filters**.

![Insights applies the recorded facility to meeting counts, attendance coverage and follow-up queues.](manual-assets/54-facility-insights.png)

**Include child facilities recorded with the meeting** uses each occurrence's saved hierarchy. Untick it for only that exact facility. Select **Facility not assigned** to find unmapped meetings. Facility choices show current labels, while each meeting's detail and reports retain its recorded path.

The same filter applies to meeting totals, status counts, attendance coverage, overdue actions and the minutes queue. Organizers still see only meetings they organize. A facility filter never expands their permissions.

Meeting details, attendance reports, minutes/action reports, downloaded summaries and CSV files now show the recorded facility. CSV adds **Facility ID** and **Recorded facility** at the end of the columns. Personal attendance exports remain personal.

**Try the complete flow:** assign an employee → choose a series facility → generate an occurrence → filter and add participants → run the meeting → view the recorded facility in reports. Renaming a facility later should not change that occurrence's saved path.

---

## 62 • See who has the chat open

Open **Chat** and choose a facility discussion, announcement channel or private conversation.

![Daniel can see that Mira has this channel open and is typing. Her unfinished message is not shown.](manual-assets/55-chat-activity.png)

Below the channel name, the green indicator lists colleagues who have this conversation open in a visible browser tab. **Only you have this chat open** means no other current viewer was detected. This is different from the total number of people allowed to read the channel.

When a colleague types, their name appears above the message box. Only the typing signal is shared; their draft text stays in their browser until they send or save the message. The indicator disappears when they stop, clear the draft, send, leave the message box or move away.

- Opening the same channel in several tabs counts the employee once. Closing one tab keeps them visible if another is still viewing it.
- Switching channels, opening Mentions & notices, hiding the tab, leaving Chat or signing out ends that view. Brief network delays are possible.
- Read-only members can appear as viewers but cannot publish typing activity. Suspension, expired sessions and lost channel rights remove activity access. Private chat also depends on its source channel permissions.
- Activity clears during reconnects. If updates stop unexpectedly, typing expires within six seconds and the server's viewing lease expires after about 35 seconds without a heartbeat.

**Try it:** sign in as **daniel.host** and **priya.cohost** in separate browsers, then open **Safety discussion** in both. Type a draft in one browser and watch the other. Clear it without sending, then switch one browser to Mentions & notices.

These indicators are temporary and are not saved as messages, read receipts, attendance or employee work history. They reset when the API restarts. The local implementation supports one API instance.

---

## 63 • Notice chat messages while you work

You can stay on **Overview**, meeting planning or another workspace screen and still notice new chat activity.

![The Chat badge counts relevant unread messages; an alert opens the conversation.](manual-assets/56-chat-notifications.png)

The number beside **Chat** counts unread messages that match your notification preferences and current permissions. Each message counts once even if it mentions you and replies to you. Counts above 99 appear as **99+**. Channel unread counts inside Chat still include all unread messages.

Click **Open conversation** on an alert to open that channel. This does not mark messages read or acknowledge an announcement. Use **Mark as read** and the announcement's **Acknowledge** action when appropriate.

Signing in or returning after a long interruption fills the badge quietly. New activity is checked about every ten seconds; background browser tabs may delay updates. Bursts are grouped by channel, with up to three alerts shown together.

You do not receive a popup for a conversation already open in your visible tab. Alerts clear when you sign out or lose access. If a request fails, the badge clears until access can be verified again.

---

## 64 • Choose your chat notification preferences

Open **Chat**, choose a conversation and expand **Notification preferences**.

![Choose channel alerts and separately enable sound or browser notifications.](manual-assets/57-chat-notification-preferences.png)

- **All messages:** alert for every unread message from another person.
- **Mentions, replies & announcements:** the default. Alert for messages directed to you, replies to your messages and announcements. Private conversations include every message.
- **Muted:** hide alerts and the navigation badge contribution for this channel. Messages, channel unread counts and acknowledgement tasks remain available.

The channel choice is saved to your account and applies in other browsers. If another tab changes it first, refresh before saving again.

**Sound** and **Browser alerts** are off by default and apply to this account in this browser. Enabling browser alerts asks for browser permission. Denying permission leaves in-app alerts working. Browser alerts use generic text without message content and appear when the app tab is hidden. They require a supported browser on HTTPS or localhost with SafetyMeet still open.

After reopening the app, sound may need to be activated by switching it off and on. Multiple tabs coordinate alerts when browser storage and locking are available; separate browsers can each alert. These are browser alerts, not closed-app push notifications or email.

---

## 65 • Share a document in Chat

Open **Chat**, choose a conversation and select **Add document** below the message box.

![A checked document stays in your draft until you send the message.](manual-assets/58-chat-document-draft.png)

1. Choose a **PDF**, **DOCX**, **XLSX** or **PPTX** file, up to **10 MB**.
2. Wait while the application checks its type and scans it. A successful upload shows **Scan passed** beside its name.
3. Add a short explanation, such as “Read these safety instructions before the inspection.”
4. Select **Send message**. Other channel members can now download the document.

You may attach **three files in total**, combining documents and images. Use **Add image** for PNG, JPEG and WebP previews. A document displays a download card rather than an image preview.

Selecting a file does not send it. The × beside a draft attachment removes it from the draft. Unsent uploads expire after 24 hours. Upload permission comes from your chat role; read-only members cannot upload.

Legacy DOC/XLS/PPT, macro-enabled Office files, embedded files, active controls and unsupported formats are rejected. Password-protected Office packages are not supported. Keep the file in a supported format rather than simply changing its filename.

---

## 66 • Download documents and understand a failed check

A shared document appears as a card with its filename, size, scan result and **Download document**.

![The recipient downloads the original checked document from its message card.](manual-assets/59-chat-document-download.png)

Select **Download document** and open the saved file in the appropriate PDF or Office application. Your channel access is checked again for each download. An unsent draft is available only to its uploader.

If a message is removed, its document is no longer downloadable. Losing channel access or being suspended also removes download access. The application rejects a stored document whose bytes differ from the checked version. Files already downloaded to someone's device cannot be recalled.

If a document cannot be approved, it is not attached or shared. Try a different supported file, or retry later if checking is unavailable. An administrator should check scanner availability and configuration. Large Office packages and damaged files may also be rejected.

The local Windows setup uses **Microsoft Defender**. A loopback **ClamAV** service is supported for other deployments. No “skip scanning” switch is provided. A passed scan records the result at upload time; it is not a guarantee that every possible threat was detected.

Default allowances are **50 MB of documents per employee per day** and **20 pending attachments**, shared with image drafts. Chat administrators still control who can upload through role permissions.

---

## 67 • Create a private group

Use a private group when selected colleagues need a smaller conversation, such as an inspection team.

![Choose a source conversation and people, then confirm that group history will be shared.](manual-assets/60-chat-group-create.png)

1. Open **Chat → Private groups → New group**.
2. Enter a name and choose a **Source facility conversation**. You need **Send messages** and **Use private chat** there.
3. Select colleagues. Only people with private-chat access in that source conversation are eligible. You are automatically included as **Owner**.
4. Read and tick the history confirmation, then choose **Create group**.
5. The group opens under **Private groups** in the channel list. Send messages, reply, mention a member or share an image/document as usual.

A group supports **50 people**, including its owner. One person may own **20 active groups**. The member picker shows the first 500 eligible people. Facility membership alone does not add someone to a private group.

Group membership is an additional requirement. Each person's source role still controls sending, uploads and moderation. A transfer to another facility or a restriction can remove access. Workspace administrators are not automatically group readers.

New and re-added members can read **earlier group messages and shared files**. Confirm this before adding someone. Groups use the existing notification choices; private-group messages qualify by default unless muted.

---

## 68 • Manage group members and ownership

Open the group, then **People & tools → Group members & settings**. **Chat → Private groups** also lists your groups, including archived ones.

![The owner manages group membership, roles and ownership without changing facility permissions.](manual-assets/61-chat-group-members.png)

- **Owner:** rename, add/remove members, choose managers, transfer ownership, archive and restore.
- **Manager:** rename and add/remove ordinary members. Managers cannot remove the owner or other managers, change roles or transfer ownership.
- **Member:** participate according to existing source permissions and leave the group.

**Add members** requires confirmation that the new person can read earlier history. **Remove member** revokes future group messages and file downloads; saved copies cannot be recalled. Every change asks for confirmation, and a concurrent change requires refreshing the details.

An owner must use **Make owner** to transfer ownership before leaving. The former owner becomes a manager. If the owner loses source access, no automatic takeover occurs; an administrator can review and restore that person's account/facility permissions when appropriate.

**Archive group** hides the conversation and stops message/file access without deleting history. The eligible owner can choose it in **Private groups** and select **Restore group**. A suspended or read-only owner cannot manage it until the restriction is resolved. Member roles do not override facility restrictions.

---

## 69 • Set a chat retention policy and review its scope

An administrator opens **Facilities & chat → Retention**. Cleanup starts **off** for every conversation. Saving a policy never removes messages, and there is no scheduled message-cleanup job.

![A preview shows the date, affected counts, protected records and private-chat scope without revealing message content.](manual-assets/62-chat-retention-preview.png)

1. Choose the **Facility conversation**. Archived conversations are also available.
2. Enable **Allow reviewed cleanup** and choose how many days to keep messages: **1–3,650**. Age uses the original creation time.
3. Optionally include the private chats and groups created from that conversation. They are excluded by default; unrelated facility conversations stay outside this policy.
4. Enter a reason and select **Save policy**.
5. Select **Preview cleanup**. Review the cutoff, scope, message count, files and stored revisions. The preview lasts **10 minutes** and includes at most the **oldest 500 eligible messages**.

**Protected:** pinned messages, every reported message (including resolved reports), and acknowledgement-required announcements. Recent messages and meeting records are kept. Protection categories can overlap.

The administrator sees counts, not private message text, authors or filenames. If the selected content, policy or access settings change, generate a new preview before continuing.

---

## 70 • Confirm cleanup and check file removal

After reviewing a preview, tick the acknowledgement, type **REMOVE CONTENT**, enter a reason and choose **Remove reviewed content**. The application cannot undo this cleanup.

![The cleanup receipt and history show the affected messages and whether attachment files still need removal.](manual-assets/63-chat-retention-history.png)

Cleanup removes eligible message text, stored revisions, reactions, notices and attachment links. The message ID, author and date remain as a **Removed by retention policy** placeholder, so a newer reply still has a valid parent. Already hidden messages can also have their retained content cleaned.

Protected messages, moderation evidence, audit history, accounts, facilities, group memberships and meeting records remain. Backup copies and files already saved elsewhere are not erased. Keep database and private attachment-storage backups together if recovery from a backup is required.

Files are removed after the database change succeeds. **Pending** means application access has ended but file removal has not finished. Storage failures are retried automatically. Use **Refresh status** to check progress, or **Retry pending files** after storage access is restored. The queue also handles expired unsent uploads.

**Recent cleanup runs** records the administrator, time, scope, counts and reason. Repeating the same submitted preview returns the recorded run and cannot remove a different batch. For more than 500 eligible messages, review and confirm a new preview for each batch.

To stop further cleanup, untick **Allow reviewed cleanup**, enter a reason and save. Existing demo data is not cleared merely by installing this feature.

---

## 71 • Report and follow up an incident

Anyone can open **Incidents** and choose **Report an incident**: what happened, type, severity, when, where, the facility (your own is filled in), witnesses and people involved. You see the reports you filed, recorded or are named in.

| Status | Meaning | Who moves it on |
| --- | --- | --- |
| Open | Reported, not yet looked at | The reporter can still **Correct report** |
| Under review | Being investigated; set by **Start review** or automatically when a review meeting is created | Safety administrators and the organizers of that facility |
| Closed | Finished. **Close…** asks for the outcome: what was found and what was done | **Reopen…** asks for a reason |

Injury details are sensitive, so organizers only see reports of the facilities they are assigned to (and everything below them). Administrators see every report and can move one to another facility, which hands it to that site's organizers. Open **Details** on a report to read its history: who reported, corrected, reviewed, closed or reopened it, and when. A review meeting created from a report belongs to the report's facility.

