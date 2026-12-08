import assert from 'node:assert/strict';
import { mediaBrowser } from './media-browser.mjs';

// Browser walkthrough: an administrator assigns two action items to an employee during a meeting; the employee
// sees the badge, opens My action items, starts one, completes the other with a note and opens an update.
// Requires `ng serve` on :4200.
export async function verifyMyWorkBrowser({ apiUrl, request, sql }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-my-work-browser-2026!';
  sql(`INSERT INTO "ActionItemStatusMaster" ("ActionItemStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (201,'Open','N'),(202,'In Progress','N'),(203,'Completed','N'),(204,'Cancelled','N') ON CONFLICT DO NOTHING;
    INSERT INTO "PriorityMaster" ("PriorityId","PriorityName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (211,'Medium','N'),(212,'High','N') ON CONFLICT DO NOTHING;
    INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (7801,'Kavya Menon','MW7801','mw7801@example.invalid','N') ON CONFLICT DO NOTHING;`);
  ok(await request('accounts', { employeeId: 7801, username: 'my-work-browser', role: 'Employee', temporaryPassword: password }));
  sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=7801`);
  const series = ok(await request('MeetingSeries', { meetingCodePrefix: 'MW', title: 'Press shop safety walk', meetingTypeId: 21, meetingModeId: 11, isRecurring: 'N', isActive: 'Y' }));
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const meeting = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'MW-BROWSER', occurrenceDate: today,
    scheduledStartDateTime: today + 'T09:00:00', scheduledEndDateTime: today + 'T10:00:00', meetingStatusId: 82, timeZone: 'Asia/Kolkata' }));
  ok(await request('MeetingParticipant', { meetingOccurrenceId: meeting.meetingOccurrenceId, employeeId: 7801, participantRoleId: 92, invitationStatusId: 101, isRequired: 'Y' }));
  ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: meeting.meetingOccurrenceId }));
  for (const [text, date] of [['Fit the missing guard on press 3', '2026-11-20'], ['Re-train the night shift on lockout', '2099-01-15']])
    ok(await request('MeetingActionItem', { meetingOccurrenceId: meeting.meetingOccurrenceId, meetingAgendaId: null, actionDescription: text, assignedToEmployeeId: 7801, targetDate: date, priorityId: 212 }));
  assert.equal(sql(`SELECT count(*) FROM "WorkNotice" WHERE "EmployeeId"=7801 AND "Kind"='ActionAssigned'`), '2');

  const card = text => `Array.from(document.querySelectorAll('.items>li')).find(l=>l.textContent.includes(${JSON.stringify(text)}))`;
  const b = await mediaBrowser(apiUrl, 'my-work-employee');
  try {
    await b.send('Page.navigate', { url: b.appUrl + 'dashboard' });
    await b.waitFor(`!!document.querySelector('#username')`);
    await b.input('username', 'my-work-browser'); await b.input('password', password); await b.click('Sign in');
    await b.waitFor(`document.querySelector('nav a[href$="/my-actions"] .nav-badge')?.textContent==='2'`);
    assert.equal(await b.evaluate(`document.querySelector('nav a[href$="/my-actions"] .nav-badge').classList.contains('warn')`), true, 'overdue work is highlighted');
    await b.evaluate(`document.querySelector('nav a[href$="/my-actions"]').click()`);
    await b.waitFor(`document.querySelector('h1')?.textContent==='My action items' && !!(${card('Fit the missing guard')}) && document.querySelectorAll('.notices .unread').length===2`);
    await b.screenshot('my-work-list.png');
    await b.evaluate(`Array.from((${card('Re-train the night shift')}).querySelectorAll('button')).find(x=>x.textContent.trim()==='Start').click()`);
    await b.waitFor(`document.querySelector('.alert-success')?.textContent.includes('in progress') && (${card('Re-train the night shift')}).textContent.includes('In Progress')`);
    await b.evaluate(`Array.from((${card('Fit the missing guard')}).querySelectorAll('button')).find(x=>x.textContent.trim()==='Complete…').click()`);
    await b.waitFor(`!!(${card('Fit the missing guard')}).querySelector('textarea')`);
    await b.evaluate(`(() => { const t=(${card('Fit the missing guard')}).querySelector('textarea'); t.value='Guard fitted and checked by the supervisor.'; t.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await b.screenshot('my-work-complete.png');
    await b.click('Mark complete');
    await b.waitFor(`document.querySelector('.alert-success')?.textContent.includes('Action completed') && !(${card('Fit the missing guard')}) && document.querySelector('nav a[href$="/my-actions"] .nav-badge')?.textContent==='1'`);
    assert.equal(sql(`SELECT s."StatusName"||'|'||a."ClosedBy" FROM "MeetingActionItem" a JOIN "ActionItemStatusMaster" s USING ("ActionItemStatusId") WHERE a."ActionDescription"='Fit the missing guard on press 3'`), 'Completed|7801');
    await b.click('Mark all as read');
    await b.waitFor(`document.querySelectorAll('.notices .unread').length===0`);
    await b.evaluate(`document.querySelector('.notices button').click()`);
    await b.waitFor(`location.pathname.endsWith('/meeting-actions/${meeting.meetingOccurrenceId}')`);
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
}
