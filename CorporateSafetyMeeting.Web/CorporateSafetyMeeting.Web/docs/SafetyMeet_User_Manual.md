---
title: SafetyMeet User Manual
subtitle: How to plan, run and follow up safety meetings, report incidents and work together — step by step, with screenshots.
audience: Employees, meeting organizers and administrators
edition: Version 1.0 · December 2026
product: Corporate Safety Meeting (SafetyMeet), local-network edition
---

[[TOC]]

# 1. About SafetyMeet

SafetyMeet is the company's workspace for safety meetings. It brings everything around a meeting into one place: who attends, the agenda, the invitation, the live video meeting, attendance, the minutes and the follow-up tasks. It also lets anyone report an incident and lets the right people review and close it.

> **Note:** The screenshots in this manual were taken from the application with fictional demonstration data. Names, plants and meetings are examples, not real records.

## The meeting journey

Every meeting follows the same four steps. The application is organised around them, and the meeting page highlights the step a meeting is at.

| Step | What happens | Who does it |
|---|---|---|
| 1. Plan | Choose the title, type, date, time, place, repeat pattern and people. | Organizer or administrator |
| 2. Invite | Add an agenda and send invitations; people reply from their inbox. | Organizer; attendees reply |
| 3. Meet | The host starts the meeting; people join the video room or are marked present in the room. | Host and attendees |
| 4. Follow up | Review attendance, record and approve the minutes, assign and complete action items. | Organizer, host and owners of tasks |

## Who can do what

| Role | Can do |
|---|---|
| Employee | See their own meetings, reply to invitations, join meetings, complete their action items, chat, report incidents. |
| Organizer | Everything an employee can do, plus plan meetings, manage their own meetings and series, and review incidents of their own facilities. |
| Administrator | Everything, plus manage employees, sign-in accounts, facilities, chat settings and every meeting and incident. |
| Guest | An external person invited by a link to one meeting; can only join that meeting. |

# 2. Getting started

## Open SafetyMeet

SafetyMeet runs on the company network. Open the address your administrator gives you in Chrome or Edge, for example **https://192.168.1.85:8443/CorporateSafetyMeeting.Web/**.

> **Tip:** On a new computer, your administrator first installs the SafetyMeet certificate (a one-time step). Without it the browser shows a security warning and the camera and microphone cannot be used.

## Sign in

Enter the username and password your administrator gave you and select **Sign in**. The first time, you are asked to choose your own password (at least 12 characters).

![The sign-in page.](user-manual-assets/m01-sign-in.png)

## The Overview page

After signing in you arrive at the **Overview**. It answers the question "what is next for me?".

- **Your next meeting** (top left) shows the next meeting you can join, or the one happening now, with a button to open it.
- **How SafetyMeet works** (top right) lists the main steps for your role. Close it with **×**; bring it back with **How it works**.
- The **tabs** (Today, Next 7 days, Upcoming, In progress, Overdue, Past, All meetings) choose which meetings are listed. The number on each tab is how many it holds.
- **Search** finds meetings by title, code or location. **Status** narrows the list, and **Dates** opens a From/To date range.
- Meetings are grouped under headings (Today, Tomorrow, This week, Later) and shown 20 at a time; use **Previous** and **Next** at the bottom.

![Overview for an administrator: next meeting, the how-it-works guide, view tabs and the meeting list.](user-manual-assets/m02-overview-admin.png)

![Overview for an employee. The menu shows only the pages an employee uses; badges show unread messages and open tasks.](user-manual-assets/m03-overview-employee.png)

## The menu

The menu on the left is grouped by purpose. You only see the parts your role can use.

| Menu item | Use it to |
|---|---|
| Plan a meeting (green button) | Create a new one-off or repeating meeting with its people, on one page. |
| Overview | See your meetings and what comes next. |
| Inbox | Read invitations and meeting updates, and reply. The badge shows unread messages. |
| My action items | See every task assigned to you across meetings. The badge turns amber when something is overdue. |
| Chat | Talk with colleagues in your facility channels and private groups. |
| Incidents | Report an incident and follow its review. |
| Meeting setup | Advanced: work directly with meeting series, dates and places, repeat rules and people. |
| Insights | Charts and figures about meetings, attendance and follow-up. |
| Employees, Employee accounts, Facilities & chat | Administration (administrators only). |

Your name at the bottom of the menu opens **Account**, where you can change your password. **Sign out** ends your session.

## On a phone or tablet

SafetyMeet works in the phone's browser. The menu is behind the **☰** button at the top left.

![Overview on a phone.](user-manual-assets/m04-mobile-overview.png)

![The menu opened on a phone.](user-manual-assets/m04b-mobile-menu.png)

# 3. Planning a meeting

Organizers and administrators plan meetings with **Plan a meeting** at the top of the menu. One page covers everything; nothing is sent to anybody until you send the invitations.

## Plan a meeting, step by step

1. Select **Plan a meeting**.
2. **What is the meeting?** Enter a title, choose the meeting type and how people will meet: **Online** (built-in video room), **Physical** (in a room, enter the location) or **Hybrid** (both). Optionally choose the facility and describe the purpose.
3. **When?** Choose the date, start and end time and time zone. To repeat the meeting, choose **Repeat** (for example Weekly), the days, and when it ends (after a number of meetings or on a date). The page summarises how many meetings will be created.
4. **Who should attend?** Choose the host (who starts and ends the meeting) and tick the participants. Search by name or code, filter by facility, or use **Select all shown**.
5. Select **Create meeting**. The confirmation page links to the next steps: send invitations, add the agenda and review participants.

![Plan a meeting: what the meeting is and when it happens (here, a weekly meeting).](user-manual-assets/m05-plan-meeting.png)

![Choosing participants: search, facility filter and ticks; the host is always included.](user-manual-assets/m06-plan-meeting-people.png)

> **Tip:** For a repeating meeting, the people you choose become the series' default list: meetings added to the series later include them automatically.

## Meeting setup (advanced)

**Meeting setup** gives direct access to the parts that Plan a meeting creates for you. The numbered bar at the top of these pages shows the order:

1. **Series** — the meeting's title, type and format. Deactivated series can be shown and restored.
2. **Dates & place** — the schedule: first date, times, time zone, location and whether online attendance is allowed.
3. **Repeat & create** — the repeat rule, and the button that creates the actual meetings from it.
4. **People** — who attends each meeting, with roles (host, co-host, participant…).

![Meeting setup, step 1: the list of meeting series with Edit and Deactivate.](user-manual-assets/m23-setup-series.png)

![Meeting setup, step 2: dates and places.](user-manual-assets/m24-setup-schedules.png)

![Meeting setup, step 3: the repeat rule of a series and the meetings created from it.](user-manual-assets/m25-setup-recurrence.png)

# 4. Preparing a meeting

## The meeting page

Open any meeting from the Overview with **View meeting**. The meeting page shows the date, time, place and status, the **next step** for you, and the **meeting workspace** grouped into the three stages **Prepare, Meet and Follow up**. The stage the meeting is at is highlighted and marked **Now**.

![A scheduled meeting. "Prepare" is the current stage. Reschedule and Cancel are under Meeting controls.](user-manual-assets/m07-meeting-details.png)

| Stage | Contains |
|---|---|
| 1. Prepare | Agenda, participants, invitations and external guests. |
| 2. Meet | The meeting room (while the meeting is in progress) and attendance. |
| 3. Follow up | Minutes, action items, reports and email delivery. |

## Agenda

The agenda lists the topics, presenters and estimated minutes. Organizers add, edit, reorder and remove topics before the meeting. During the meeting, the host marks each topic as started, completed, skipped or deferred, and everyone sees the progress.

![The agenda of a meeting with its discussion plan and progress.](user-manual-assets/m09-agenda.png)

## Participants

**Manage participants** shows who is invited to a meeting, their role and whether attendance is required. Use **+ Add people** to add many people at once: tick them, filter by facility, or copy everyone from another meeting. You can add them to this meeting only, or to every upcoming meeting in the series.

![The participant list of a meeting.](user-manual-assets/m10-participants.png)

![Add people: tick several people at once, or copy the people from another meeting.](user-manual-assets/m11-add-people.png)

## Invitations and reminders

**Manage invitations** prepares the invitation: check the time zone and joining instructions, choose the recipients, preview and publish. The invitation appears in each person's **Inbox** (and by email when email is configured). If the meeting changes later, publishing again sends a new revision to the people you choose. An optional **automatic reminder** can be scheduled before the meeting.

![Invitations & reminders: instructions, recipients and preview.](user-manual-assets/m12-invitations.png)

## External guests

People from outside the company can be invited with a personal link from **External guests** on the meeting page. A guest can only join that one meeting, and the link can be withdrawn.

# 5. For attendees: inbox and joining

## Read and reply to invitations

The **Inbox** lists invitations, reminders and changes to your meetings. Unopened messages are highlighted and counted on the menu badge. Open a message to see the details and reply **Accept**, **Tentative** or **Decline**, so the organizer knows who is coming.

![The Inbox with invitations and meeting changes.](user-manual-assets/m13-inbox.png)

## Join a meeting

Open the meeting from the Overview or the invitation. When the host has started it, **Join** becomes available on its own — there is no need to refresh. Inside the meeting room you choose how to connect:

- **Connect camera & mic** — a video call.
- **Audio only** — microphone without camera.
- **Listen only** — no microphone or camera, for example in a noisy area.

![Choosing how to connect when entering the meeting room.](user-manual-assets/m14a-room-connect.png)

> **Tip:** Use headphones to avoid echo. Audio and video are not recorded.

# 6. Running a meeting

## Start the meeting

The host (or organizer) opens the meeting page and selects **Start and join**: the meeting starts and the room opens in one step. **Start without joining** starts it without entering the room, which is useful for in-person meetings. A meeting can be started from 30 minutes before its scheduled time.

## In the meeting room

![A video meeting with three people. The green shapes are a simulated test camera.](user-manual-assets/m14-video-call.png)

| Control | What it does |
|---|---|
| Mute microphone / Turn camera off | Switch your microphone or camera on and off at any time. |
| Share screen | Show a window or your screen to everyone. |
| Retry connections | Reconnect the audio and video if someone cannot be seen or heard. |
| Disconnect audio/video | Stay in the room (and keep counting attendance) without using camera or microphone. |
| Leave room | Leave the meeting. You can rejoin while it is still in progress. |
| End meeting for everyone | Host only: ends the meeting and closes the room for all. |

The room also shows **who is present**, **your attendance time** and a **meeting chat** for quick questions during the meeting. Links at the top open the agenda, minutes, actions and attendance in a new tab without leaving the call.

## In-person meetings: take attendance for everyone

For physical or hybrid meetings, the host opens **Attendance** during the meeting and uses **Take attendance**: select **Everyone present**, change the few people who are late, absent or excused, and save. People who joined online are recorded automatically.

![Taking attendance for everyone at once during an in-person meeting.](user-manual-assets/m15a-roll-call.png)

## Reschedule or cancel

Before a meeting starts, **Reschedule** moves it to a new date and time, and **Cancel meeting** cancels it with a reason. Participants are informed in their inbox. A meeting whose time passed without being started is shown as **Overdue** and should be rescheduled or cancelled.

![A cancelled meeting keeps its history and shows the reason.](user-manual-assets/m29-cancelled.png)

# 7. Following up

When the meeting has ended, the meeting page highlights **Follow up**.

![A completed meeting: the Follow up stage is now current.](user-manual-assets/m08-meeting-details-completed.png)

## Attendance

**Attendance** shows everyone who was invited, their room visits and total time. After the meeting, the organizer can review and correct outcomes (for example mark someone as excused) with a reason; the original record stays visible.

![Attendance review after a meeting.](user-manual-assets/m15-attendance.png)

## Minutes and decisions

**Minutes** records the summary, discussion, decisions and conclusion. Minutes are prepared as a draft and then approved; approved minutes are locked, and every revision is kept in the history. Participants are told when minutes are approved.

![Approved (finalized) minutes with revision history.](user-manual-assets/m16-minutes.png)

## Action items

**Action items** are the tasks agreed in the meeting, each with an owner, due date and priority. The owner moves a task from **Open** to **In progress** to **Completed**. Owners are notified when a task is assigned to them and again when it becomes overdue.

![The action items of a meeting.](user-manual-assets/m17-actions.png)

## My action items

**My action items** collects every task assigned to you across all meetings, overdue first, with **Start** and **Complete** buttons. **Updates** lists what happened recently: new assignments, overdue tasks and approved minutes.

![My action items for an employee.](user-manual-assets/m18-my-actions.png)

## Reports and downloads

**Reports & downloads** produces a printable meeting report (details, agenda, attendance, minutes and actions) and attendance exports as CSV for spreadsheets.

![The meeting report.](user-manual-assets/m19-report.png)

# 8. Incidents

Anyone can report an incident, near miss or unsafe condition. Reports are reviewed by safety administrators and by the organizers of the facility where it happened.

## Report an incident

1. Open **Incidents** and select **Report an incident**.
2. Describe what happened: a short title, type, severity, date and time, location and facility (yours is filled in).
3. Describe the event and any immediate action taken, and add witnesses and people involved.
4. Select **Submit incident**. You can still **Correct report** while it is Open.

![Reporting a near miss.](user-manual-assets/m21-incident-report.png)

## Review and close

| Status | Meaning |
|---|---|
| Open | Reported, not yet reviewed. The reporter can still correct it. |
| Under review | Being investigated. Set with **Start review**, or automatically when a review meeting is created. |
| Closed | Finished. **Close…** asks for the outcome: what was found and what was done. **Reopen…** asks for a reason. |

Reviewers can create an **incident review meeting** directly from the report; the people named in the report are pre-selected. Every change is kept in the incident's history under **Details**.

![A closed incident with its outcome and full history.](user-manual-assets/m21a-incident-closed.png)

> **Important:** Injury details are sensitive. Organizers only see incidents of the facilities they are assigned to; employees see the reports they filed or are named in.

# 9. Chat

**Chat** has a channel for each part of the organisation you belong to (for example a plant or department), announcement channels, direct messages and private groups. You can reply, mention colleagues, react, and attach images and documents (documents are checked for safety before others can download them). The menu badge shows unread messages.

![A facility chat channel.](user-manual-assets/m22-chat.png)

# 10. Insights

**Insights** (organizers and administrators) shows where meetings stand: the number of meetings, overdue action items, minutes still to prepare or approve, meetings by status, and how complete attendance records are month by month. Filter by date range, department, meeting type and facility.

![The Insights page.](user-manual-assets/m20-insights.png)

# 11. Administration

These pages are for administrators.

## Employees

The **Employees** directory lists everyone, with code, department and facility. Add, edit, archive and restore employees here. Archiving signs the person out and keeps their meeting history.

![The employee directory.](user-manual-assets/m26-employees.png)

## Employee accounts

**Employee accounts** creates sign-in accounts for employees, sets their role (Employee, Organizer, Administrator), enables or disables them, and resets passwords. A reset gives a temporary password that the person must change at their next sign-in.

![Sign-in accounts and roles.](user-manual-assets/m27-accounts.png)

## Facilities and chat

**Facilities & chat** builds the organisation tree (company, units, plants, departments), assigns people to facilities, links meetings to facilities, and controls chat roles, channels and message retention.

![The facility structure.](user-manual-assets/m28-facilities.png)

## Your account

Everyone can open **Account** from their name at the bottom of the menu to see their details and change their password.

![The Account page.](user-manual-assets/m30-account.png)

# 12. Tips and troubleshooting

| Problem | What to do |
|---|---|
| The browser shows a security warning | The SafetyMeet certificate is not installed on this computer. Ask the administrator to install it. |
| I cannot find a meeting | Check the **All meetings** tab and clear the search, status and dates. You only see meetings you are invited to or organize. |
| Join is not available | The host has not started the meeting yet. The page enables Join by itself when they do. |
| Others cannot hear or see me | Check the browser allowed camera and microphone, then use **Retry connections**. Try **Audio only** on a weak network. |
| A page says I am not allowed | That page is for another role. The Overview explains which. Ask an administrator if you need access. |
| The meeting shows "Overdue" | Its time passed without being started. Reschedule or cancel it from the meeting page. |
| I forgot my password | Ask an administrator to reset it; you will choose a new one at the next sign-in. |

# 13. Glossary

| Term | Meaning |
|---|---|
| Meeting series | The reusable plan of a meeting: title, type and format. A one-off meeting is a series with one meeting. |
| Schedule | The date, time, time zone and place of a series. |
| Repeat rule (recurrence) | How often a series repeats, for example every Monday for 10 weeks. |
| Meeting (occurrence) | One dated meeting created from a series. |
| Host / co-host | The person who starts and ends the meeting, and their stand-in. |
| Invitation revision | A new version of the invitation, sent when the meeting details change. |
| Roll call | Marking attendance for everyone at once during an in-person meeting. |
| Minutes | The written record of the discussion and decisions, approved after the meeting. |
| Action item | A task agreed in a meeting, with an owner and due date. |
| Facility | A part of the organisation (unit, plant, department) used for chat, meetings and incidents. |
| Overdue | A meeting that was never started, or a task past its due date. |
