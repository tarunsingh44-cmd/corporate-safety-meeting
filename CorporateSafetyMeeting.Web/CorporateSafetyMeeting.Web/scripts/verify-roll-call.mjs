import assert from 'node:assert/strict';
import { mediaBrowser } from './media-browser.mjs';

// Browser walkthrough: during an in-person meeting the host takes a roll call for everyone at once; after the
// meeting the administrator reviews everyone with one reason. Requires `ng serve` on :4200.
export async function verifyRollCallBrowser({ apiUrl, request, sql, credentials, createSeries }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-roll-call-browser-2026!';
  sql(`INSERT INTO "AttendanceStatusMaster" ("AttendanceStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (114,'Late','N'),(115,'Excused','N') ON CONFLICT DO NOTHING;
    INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (7951,'Hana Host','RB7951','rb1@example.invalid','N'),(7952,'Arjun Iyer','RB7952','rb2@example.invalid','N'),
    (7953,'Bea Costa','RB7953','rb3@example.invalid','N'),(7954,'Chidi Okafor','RB7954','rb4@example.invalid','N') ON CONFLICT DO NOTHING;`);
  ok(await request('accounts', { employeeId: 7951, username: 'roll-browser-host', role: 'Employee', temporaryPassword: password }));
  sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=7951`);
  const series = await createSeries({ title: 'Warehouse safety huddle', meetingModeId: 12 });
  const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const id = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'RB-' + series.meetingSeriesId, occurrenceDate: day,
    scheduledStartDateTime: day + 'T09:00:00', scheduledEndDateTime: day + 'T10:00:00', meetingStatusId: 82, physicalLocation: 'Dock 2' })).meetingOccurrenceId;
  for (const employeeId of [7951, 7952, 7953, 7954])
    ok(await request('MeetingParticipant', { meetingOccurrenceId: id, employeeId, participantRoleId: employeeId === 7951 ? 91 : 92, invitationStatusId: 101, isRequired: 'Y' }));
  ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: id }));
  const row = name => `Array.from(document.querySelectorAll('app-roll-call-panel li')).find(l=>l.textContent.includes(${JSON.stringify(name)}))`;
  const browsers = [];
  try {
    const host = await mediaBrowser(apiUrl, 'roll-call-host'); browsers.push(host);
    await host.send('Page.navigate', { url: host.appUrl + 'meeting-attendance/' + id });
    await host.waitFor(`!!document.querySelector('#username')`);
    await host.input('username', 'roll-browser-host'); await host.input('password', password); await host.click('Sign in');
    await host.click('Take attendance');
    await host.click('Everyone present');
    await host.evaluate(`Array.from((${row('Chidi Okafor')}).querySelectorAll('label')).find(l=>l.textContent.trim()==='Absent').querySelector('input').click()`);
    await host.waitFor(`document.querySelector('app-roll-call-panel .count')?.textContent==='4 of 4 marked'`);
    await host.screenshot('roll-call-live.png');
    await host.click('Save 4 people');
    await host.waitFor(`document.querySelector('.scope-note[role=status]')?.textContent.includes('4 people recorded') && document.body.innerText.includes('Manual record')`);
    assert.equal(sql(`SELECT string_agg(a."EmployeeId"||':'||s."StatusName",',' ORDER BY a."EmployeeId") FROM "MeetingAttendance" a JOIN "AttendanceStatusMaster" s USING ("AttendanceStatusId") WHERE a."MeetingOccurrenceId"=${id}`),
      '7951:Present,7952:Present,7953:Present,7954:Absent');

    ok(await request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: id }));
    const admin = await mediaBrowser(apiUrl, 'roll-call-admin'); browsers.push(admin);
    await admin.send('Page.navigate', { url: admin.appUrl + 'meeting-attendance/' + id });
    await admin.waitFor(`!!document.querySelector('#username')`);
    await admin.input('username', credentials.username); await admin.input('password', credentials.password); await admin.click('Sign in');
    await admin.click('Review everyone');
    await admin.waitFor(`document.querySelector('app-roll-call-panel .count')?.textContent==='4 of 4 marked'`);
    await admin.evaluate(`Array.from((${row('Chidi Okafor')}).querySelectorAll('label')).find(l=>l.textContent.trim()==='Excused').querySelector('input').click()`);
    await admin.evaluate(`Array.from(document.querySelectorAll('app-roll-call-panel .check input'))[1].click()`);
    await admin.screenshot('roll-call-review.png');
    await admin.click('Save 4 people');
    await admin.waitFor(`document.querySelector('.scope-note[role=status]')?.textContent.includes('Reviewed attendance saved for 4 people')`);
    assert.equal(sql(`SELECT string_agg("EmployeeId"||':'||"StatusName",',' ORDER BY "EmployeeId") FROM "MeetingAttendanceCorrection" WHERE "MeetingOccurrenceId"=${id}`),
      '7951:Present,7952:Present,7953:Present,7954:Excused');
    for (const b of browsers) assert.deepEqual(b.errors, []);
  } finally { for (const b of browsers) await b.close(); }
}
