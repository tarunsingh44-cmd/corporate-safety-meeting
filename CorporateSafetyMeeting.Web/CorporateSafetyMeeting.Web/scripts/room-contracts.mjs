import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { connectRoom, eventually } from './room-client.mjs';

export function registerRoomTests({ request, sql, authClient, apiUrl, createSeries }) {
  const password = 'Synthetic-room-password-2026!'; const users = new Map(), sockets = [];
  const ok = response => { assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body.data; };
  const connect = async (employee = 301, options) => { const socket = await connectRoom(apiUrl(), users.get(employee), options); sockets.push(socket); return socket; };
  async function meeting(active = true) {
    const series = await createSeries({ title: 'Room verification' });
    const occurrence = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'ROOM-' + series.meetingSeriesId,
      occurrenceDate: '2027-10-01', scheduledStartDateTime: '2027-10-01T09:00:00', scheduledEndDateTime: '2027-10-01T10:00:00', meetingStatusId: 82 }));
    for (const employeeId of [301,302]) ok(await request('MeetingParticipant', { meetingOccurrenceId: occurrence.meetingOccurrenceId, employeeId,
      participantRoleId: employeeId === 301 ? 91 : 92, invitationStatusId: 101, isRequired: 'Y' }));
    if (active) ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: occurrence.meetingOccurrenceId }));
    return occurrence.meetingOccurrenceId;
  }
  const attendance = id => JSON.parse(sql(`SELECT COALESCE(json_agg(a ORDER BY "EmployeeId"),'[]') FROM "MeetingAttendance" a WHERE "MeetingOccurrenceId" = ${id}`));
  const intervals = id => JSON.parse(sql(`SELECT COALESCE(json_agg(i ORDER BY i."Id"),'[]') FROM "MeetingAttendanceInterval" i JOIN "MeetingAttendance" a ON a."MeetingAttendanceId"=i."MeetingAttendanceId" WHERE a."MeetingOccurrenceId"=${id}`));
  after(async () => { await Promise.allSettled(sockets.map(s => s.stop())); });

  test('rooms: transport authentication, origin checks and membership prevent unauthorized joins', async () => {
    for (const employeeId of [301,302,303]) {
      sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (${employeeId},'Room employee ${employeeId}','ROOM${employeeId}','room${employeeId}@example.invalid','N')`);
      ok(await request('accounts', { employeeId, username: 'room-' + employeeId, role: 'Employee', temporaryPassword: password }));
      // Password onboarding is covered by auth contracts. Fixtures here exercise room permissions.
      sql(`UPDATE "AppAccount" SET "MustChangePassword" = false WHERE "EmployeeId"=${employeeId}`);
      const client = authClient(); await client.request('auth/session'); ok(await client.request('auth/login', { username: 'room-' + employeeId, password })); users.set(employeeId, client);
    }
    await assert.rejects(connectRoom(apiUrl(), authClient()), /401|Unauthorized/);
    await assert.rejects(connectRoom(apiUrl(), users.get(301), { origin: 'https://untrusted.invalid' }), /403|Forbidden/);
    const scheduled = await meeting(false), active = await meeting(); const host = await connect(), outsider = await connect(303);
    await assert.rejects(host.join(scheduled), /not allowed|active|cannot|available/i);
    await assert.rejects(outsider.join(active), /not found/);
    await assert.rejects(host.join(0), /valid meeting/);
    await assert.rejects(host.connection.invoke('JoinMeeting', active, 303), /argument|invok/i);
    assert.deepEqual(attendance(active), []); await host.stop(); await outsider.stop();
  });
  test('rooms: concurrent tabs and repeated joins create one attendee and one open interval', async () => {
    const id = await meeting(); const first = await connect(), second = await connect(), participant = await connect(302, { polling: true });
    await Promise.all([first.join(id), second.join(id)]); const state = await first.join(id);
    assert.equal(state.members.length, 1); assert.equal(state.members[0].employeeId, 301); assert.equal(state.canEnd, true);
    assert.equal(attendance(id).length, 1); assert.equal(intervals(id).length, 1);
    const memberState = await participant.join(id); assert.equal(memberState.canEnd, false); assert.equal(memberState.members.length, 2);
    assert.ok(!JSON.stringify(memberState).match(/sessionId|connectionId|password|remarks/i));
    await eventually(() => first.updates.some(s => s.members.length === 2), 'Other clients receive presence changes');
    await first.leave(); assert.equal(attendance(id)[0].LeaveTime, null);
    await second.stop(); await eventually(() => attendance(id)[0].LeaveTime !== null, 'Last disconnect closes the visit');
    await participant.leave(); await participant.leave(); await participant.stop(); await first.stop();
    assert.ok(attendance(id).every(a => a.LeaveTime));
  });
  test('rooms: rejoining retains visit history and duration excludes time away', async () => {
    const id = await meeting(), host = await connect(); await host.join(id); await host.leave();
    const initial = attendance(id)[0];
    sql(`UPDATE "MeetingOccurrence" SET "ActualStartDateTime"=(now() AT TIME ZONE 'UTC')-interval '10 minutes' WHERE "MeetingOccurrenceId"=${id};
      UPDATE "MeetingAttendanceInterval" SET "JoinedOn"=(now() AT TIME ZONE 'UTC')-interval '5 minutes', "LastSeenOn"=(now() AT TIME ZONE 'UTC')-interval '4 minutes', "LeftOn"=(now() AT TIME ZONE 'UTC')-interval '4 minutes' WHERE "MeetingAttendanceId"=${initial.MeetingAttendanceId};
      UPDATE "MeetingAttendance" SET "JoinTime"=(SELECT "JoinedOn" FROM "MeetingAttendanceInterval" WHERE "MeetingAttendanceId"=${initial.MeetingAttendanceId}) WHERE "MeetingAttendanceId"=${initial.MeetingAttendanceId};`);
    const state = await host.join(id); assert.equal(state.visits.length, 2); assert.equal(state.attendedMinutes, 1); assert.ok(state.visits[0].leftOn);
    await host.heartbeat(); await host.leave(); const result = attendance(id)[0];
    assert.equal(result.MeetingAttendanceId, initial.MeetingAttendanceId); assert.equal(result.DurationMinutes, 1); assert.equal(intervals(id).length, 2); await host.stop();
  });
  test('rooms: removed assignments revoke existing WebSocket access and close attendance', async () => {
    const id = await meeting(), host = await connect(); await host.join(id);
    const participant = ok(await request('MeetingParticipant/occurrence/' + id)).find(p => p.employeeId === 301);
    ok(await request('MeetingParticipant/' + participant.meetingParticipantId, undefined, 'DELETE'));
    await eventually(() => host.closed.includes('AccessRemoved'), 'Revoked membership closes the room');
    await assert.rejects(host.heartbeat(), /no longer|permission|not found/); await assert.rejects(host.join(id), /not found/);
    assert.ok(attendance(id)[0].LeaveTime); const previous = host.updates.length;
    await host.stop(); assert.equal(host.updates.length, previous);
  });
  test('rooms: ending closes all intervals atomically and rejects reopening or manual overwrite', async () => {
    const id = await meeting(), host = await connect(), member = await connect(302); await host.join(id); await member.join(id);
    const before = attendance(id)[0];
    const manual = await request('MeetingAttendance/' + before.MeetingAttendanceId, { meetingOccurrenceId: id, employeeId: 301, attendanceStatusId: 111, joinTime: before.JoinTime }, 'PUT');
    assert.equal(manual.status, 409);
    sql(`ALTER TABLE "MeetingAuditLog" ADD CONSTRAINT "room_end_failure" CHECK ("ActionType" <> 'Ended') NOT VALID`);
    try { assert.equal((await request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: id })).status, 500); }
    finally { sql('ALTER TABLE "MeetingAuditLog" DROP CONSTRAINT "room_end_failure"'); }
    assert.ok(intervals(id).every(i => i.LeftOn === null)); assert.ok(attendance(id).every(a => a.LeaveTime === null));
    ok(await users.get(301).request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: id }));
    await eventually(() => host.closed.includes('MeetingEnded') && member.closed.includes('MeetingEnded'), 'All clients receive meeting end');
    const end = sql(`SELECT "ActualEndDateTime"::text FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId"=${id}`).replace(' ', 'T');
    assert.ok(intervals(id).every(i => i.LeftOn === end)); assert.ok(attendance(id).every(a => a.LeaveTime === end));
    await assert.rejects(host.join(id), /not allowed|active|cannot|available/i); await host.stop(); await member.stop();
  });
  test('rooms: a heartbeat racing meeting end delivers closure instead of a lifecycle error', async () => {
    const id = await meeting(), host = await connect(), member = await connect(302, { polling: true });
    await host.join(id); await member.join(id);
    await host.connection.invoke('JoinMedia', true, false);
    await member.connection.invoke('JoinMedia', false, false);
    ok(await users.get(301).request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: id }));
    try {
      const state = await member.heartbeat();
      assert.equal(state.statusName, 'Completed'); assert.equal(state.canEnd, false);
      assert.deepEqual(state.members, []); assert.deepEqual(state.mediaPeers, []);
      assert.ok(state.visits.every(visit => visit.leftOn));
    } catch (error) {
      // Maintenance can win the race and remove presence before Heartbeat starts.
      // Its closure must already have reached this connection before that rejection.
      assert.match(error.message, /no longer in the room/);
      assert.ok(member.closed.includes('MeetingEnded'));
    }
    await eventually(() => host.closed.includes('MeetingEnded') && member.closed.includes('MeetingEnded'), 'Both transports receive meeting end');
    assert.equal(sql(`SELECT count(*) FROM "MeetingRoomPresence" WHERE "MeetingOccurrenceId"=${id}`), '0');
    assert.ok(intervals(id).every(visit => visit.LeftOn));
    await host.stop(); await member.stop();
  });
  test('rooms: stale leases and previous process connections close at the last verified heartbeat', async () => {
    for (const restart of [false,true]) {
      const id = await meeting(), host = await connect(); await host.join(id);
      if (restart) sql(`UPDATE "MeetingRoomPresence" SET "InstanceId"='00000000-0000-0000-0000-000000000000' WHERE "MeetingOccurrenceId"=${id}`);
      else sql(`UPDATE "MeetingRoomPresence" SET "LastSeenOn"=(now() AT TIME ZONE 'UTC')-interval '60 seconds' WHERE "MeetingOccurrenceId"=${id}`);
      await eventually(() => host.closed.includes(restart ? 'ServerRestart' : 'ConnectionExpired'), 'Old presence is reconciled');
      assert.ok(attendance(id)[0].LeaveTime); assert.equal(intervals(id)[0].LeftOn, intervals(id)[0].LastSeenOn); await host.stop();
    }
  });
  test('rooms: account session revocation applies to already connected sockets', async () => {
    const id = await meeting(), host = await connect(); await host.join(id);
    ok(await users.get(301).request('auth/logout', {}));
    await eventually(() => host.closed.includes('AccessRemoved'), 'Logout revokes active room membership');
    await assert.rejects(host.join(id), /permission/); assert.ok(attendance(id)[0].LeaveTime); await host.stop();
  });
}
