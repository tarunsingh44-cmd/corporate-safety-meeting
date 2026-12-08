import assert from 'node:assert/strict';
import { authClient } from './auth-client.mjs';
import { connectRoom, eventually } from './room-client.mjs';

export async function verifyRoomUi({ apiUrl, appUrl, send, evaluate, waitFor, click, screenshot, request, createSeries, sql }) {
  const series = await createSeries({ title: 'Live room browser verification', meetingCodePrefix: 'ROOMUI' });
  const result = await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'ROOMUI-' + series.meetingSeriesId,
    occurrenceDate: '2027-10-02', scheduledStartDateTime: '2027-10-02T09:00:00', scheduledEndDateTime: '2027-10-02T10:00:00', meetingStatusId: 82 });
  assert.equal(result.status, 200); const id = result.body.data.meetingOccurrenceId;
  sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (401,'Browser room attendee','ROOMUI401','401@example.invalid','N')`);
  assert.equal((await request('accounts', { employeeId: 401, username: 'room-ui-attendee', role: 'Employee', temporaryPassword: 'Room-ui-temporary-2026!' })).status, 200);
  const guest = authClient(() => apiUrl); await guest.request('auth/session');
  assert.equal((await guest.request('auth/login', { username: 'room-ui-attendee', password: 'Room-ui-temporary-2026!' })).status, 200);
  assert.equal((await guest.request('auth/password', { currentPassword: 'Room-ui-temporary-2026!', newPassword: 'Room-ui-personal-2026!' })).status, 200);
  await guest.request('auth/session'); await guest.request('auth/login', { username: 'room-ui-attendee', password: 'Room-ui-personal-2026!' });
  assert.equal((await request('MeetingParticipant', { meetingOccurrenceId: id, employeeId: 401, participantRoleId: 92, invitationStatusId: 101, isRequired: 'Y' })).status, 200);
  const remote = await connectRoom(apiUrl, guest);
  // The isolated-browser HTTP interception exercises SignalR's long-polling fallback.
  // Separate protocol tests above exercise real WebSockets against the same server.
  const script = await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.WebSocket = undefined; window.EventSource = undefined;' });
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: new URL('meeting-room/' + id, appUrl).href });
    await waitFor(`document.body.innerText.includes('Meeting status: Scheduled')`);
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === 'Join room').disabled`), true);
    assert.equal((await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: id })).status, 200);
    await click('Refresh meeting'); await waitFor(`!Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === 'Join room').disabled`);
    await click('Join room'); await waitFor(`document.body.innerText.includes('1 present')`);
    await remote.join(id); await waitFor(`document.body.innerText.includes('2 present') && document.body.innerText.includes('Browser room attendee')`);
    await screenshot('meeting-room-desktop.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
    await screenshot('meeting-room-mobile.png');
    await click('Leave room'); await waitFor(`document.body.innerText.includes('You left the room')`);
    await eventually(() => remote.updates.at(-1)?.members.length === 1, 'Other attendees see departure');
    await click('Join room'); await waitFor(`document.body.innerText.includes('2 visits')`);
    await click('End meeting for everyone'); await click('Keep meeting open');
    assert.equal((await request('MeetingOccurrence/' + id)).body.data.statusName, 'Active');
    await click('End meeting for everyone'); await click('Confirm end for everyone');
    await waitFor(`document.body.innerText.includes('The meeting has ended')`);
    await eventually(() => remote.closed.includes('MeetingEnded'), 'Remote attendee receives end event');
    assert.equal(sql(`SELECT count(*) FROM "MeetingAttendance" WHERE "MeetingOccurrenceId"=${id} AND "LeaveTime" IS NULL`), '0');
    assert.equal(sql(`SELECT count(*) FROM "MeetingAttendanceInterval" i JOIN "MeetingAttendance" a ON a."MeetingAttendanceId"=i."MeetingAttendanceId" WHERE a."MeetingOccurrenceId"=${id}`), '3');
    await screenshot('meeting-room-ended-mobile.png');
  } finally { await remote.stop(); await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier }); }
}
