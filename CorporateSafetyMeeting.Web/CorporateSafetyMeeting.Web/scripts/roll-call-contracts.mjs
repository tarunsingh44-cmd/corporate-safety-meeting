import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { connectRoom } from './room-client.mjs';

// Attendance for many people at once: roll call during a meeting, and reviewed outcomes for many people after it.
// Attendance statuses: 111 Present, 112 Absent (harness), 114 Late, 115 Excused (attendance fixtures).
export function registerRollCallTests({ request, sql, authClient, apiUrl, createSeries }) {
  const base = 7900;
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-roll-call-password-2026!';
  const users = {}; const sockets = [];
  let id;
  const call = (client, entries) => client.request(`attendance/${id}/roll-call`, { entries });
  const rows = () => sql(`SELECT string_agg(a."EmployeeId"||':'||s."StatusName"||':'||(a."JoinTime" IS NOT NULL)||':'||(a."LeaveTime" IS NOT NULL)||':'||COALESCE(a."Remarks",'-'), ',' ORDER BY a."EmployeeId")
    FROM "MeetingAttendance" a JOIN "AttendanceStatusMaster" s USING ("AttendanceStatusId") WHERE a."MeetingOccurrenceId"=${id}`);
  after(async () => { await Promise.allSettled(sockets.map(s => s.stop())); });

  test('roll call: fixture meeting with a host, participants and an outsider', async () => {
    sql(`INSERT INTO "AttendanceStatusMaster" ("AttendanceStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (114,'Late','N'),(115,'Excused','N') ON CONFLICT DO NOTHING;
      INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
      (${base + 1},'Roll host','RC${base + 1}','rc1@example.invalid','N'),(${base + 2},'Roll hybrid','RC${base + 2}','rc2@example.invalid','N'),
      (${base + 3},'Roll late','RC${base + 3}','rc3@example.invalid','N'),(${base + 4},'Roll absent','RC${base + 4}','rc4@example.invalid','N'),
      (${base + 5},'Roll online','RC${base + 5}','rc5@example.invalid','N'),(${base + 6},'Roll outsider','RC${base + 6}','rc6@example.invalid','N');`);
    for (const [employee, name] of [[base + 1, 'host'], [base + 2, 'member'], [base + 6, 'outsider']]) {
      ok(await request('accounts', { employeeId: employee, username: 'roll-' + employee, role: 'Employee', temporaryPassword: password }));
      sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${employee}`);
      const client = authClient(); ok(await client.request('auth/session')); ok(await client.request('auth/login', { username: 'roll-' + employee, password }));
      users[name] = client;
    }
    const series = await createSeries({ title: 'Roll call toolbox talk', meetingModeId: 13 });
    const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    id = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'ROLL-' + series.meetingSeriesId, occurrenceDate: day,
      scheduledStartDateTime: day + 'T09:00:00', scheduledEndDateTime: day + 'T10:00:00', meetingStatusId: 82, physicalLocation: 'Canteen' })).meetingOccurrenceId;
    for (let n = 1; n <= 5; n++) ok(await request('MeetingParticipant', { meetingOccurrenceId: id, employeeId: base + n, participantRoleId: n === 1 ? 91 : 92, invitationStatusId: 101, isRequired: 'Y' }));
  });

  test('roll call: only hosts and the organizer can take it, only during the meeting, and bad input writes nothing', async () => {
    const everyone = [{ employeeId: base + 3, status: 'Present' }];
    assert.equal((await call(users.host, everyone)).status, 409, 'not before the meeting starts');
    ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: id }));
    assert.equal((await call(users.outsider, everyone)).status, 404);
    assert.equal((await call(users.member, everyone)).status, 403);
    assert.equal((await authClient().request(`attendance/${id}/roll-call`, { entries: everyone })).status, 401);
    for (const entries of [[], [{ employeeId: base + 3, status: 'Asleep' }], [{ employeeId: base + 6, status: 'Present' }], [{ employeeId: 0, status: 'Present' }]])
      assert.equal((await call(users.host, entries)).status, 400, JSON.stringify(entries));
    assert.equal((await users.host.request(`attendance/${id}/roll-call`, { entries: everyone }, 'POST', { csrf: false })).status, 403);
    assert.equal(rows(), '', 'nothing was recorded');
  });

  test('roll call: the host marks many people at once; people tracked by the room are skipped', async () => {
    // Someone who joined online already has room-tracked attendance.
    sql(`WITH a AS (INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId","EmployeeId","AttendanceStatusId","JoinTime","CreatedOn")
      VALUES (${id},${base + 5},111,timezone('UTC',now()),timezone('UTC',now())) RETURNING "MeetingAttendanceId")
      INSERT INTO "MeetingAttendanceInterval" ("MeetingAttendanceId","JoinedOn","LastSeenOn") SELECT "MeetingAttendanceId",timezone('UTC',now()),timezone('UTC',now()) FROM a;`);
    const result = await call(users.host, [{ employeeId: base + 1, status: 'Present' }, { employeeId: base + 2, status: 'Present' },
      { employeeId: base + 3, status: 'Late' }, { employeeId: base + 4, status: 'Absent' }, { employeeId: base + 5, status: 'Absent' }]);
    assert.deepEqual(ok(result), { marked: 4, joinedOnline: 1, alreadyClosed: 0, needsReview: 0 });
    assert.equal(result.body.message, '4 people recorded; 1 joined online and is tracked by the room. Present and late times run until the meeting ends.');
    assert.equal(rows(), `${base + 1}:Present:true:false:Roll call,${base + 2}:Present:true:false:Roll call,${base + 3}:Late:true:false:Roll call,${base + 4}:Absent:false:false:Roll call,${base + 5}:Present:true:false:-`);
    // A second pass corrects mistakes: the absent person arrived, the host was in fact excused.
    ok(await call(users.host, [{ employeeId: base + 4, status: 'Present' }, { employeeId: base + 1, status: 'Excused' }]));
    assert.match(rows(), new RegExp(`^${base + 1}:Excused:false:false:Roll call,.*${base + 4}:Present:true:false:Roll call`));
    assert.equal(sql(`SELECT count(*) FROM "MeetingAuditLog" WHERE "MeetingOccurrenceId"=${id} AND "ActionType"='RollCallTaken'`), '2');
    // The organizer (administrator) can take it too.
    ok(await call({ request }, [{ employeeId: base + 3, status: 'Late' }]));
  });

  test('roll call: someone marked present in the room can still join online (hybrid)', async () => {
    const before = sql(`SELECT "JoinTime" FROM "MeetingAttendance" WHERE "MeetingOccurrenceId"=${id} AND "EmployeeId"=${base + 2}`);
    const socket = await connectRoom(apiUrl(), users.member); sockets.push(socket);
    await socket.join(id);
    assert.equal(sql(`SELECT count(*)||':'||max(a."JoinTime")::text FROM "MeetingAttendanceInterval" i JOIN "MeetingAttendance" a USING ("MeetingAttendanceId")
      WHERE a."MeetingOccurrenceId"=${id} AND a."EmployeeId"=${base + 2}`), `1:${before}`);
    await socket.stop();
  });

  test('roll call: ending the meeting closes present records; nothing more can be marked', async () => {
    ok(await request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: id }));
    assert.match(rows(), new RegExp(`^${base + 1}:Excused:false:false:Roll call,.*${base + 3}:Late:true:true:Roll call,${base + 4}:Present:true:true:Roll call`));
    assert.equal((await call(users.host, [{ employeeId: base + 3, status: 'Present' }])).status, 409);
  });

  test('review many: one reason for many people after the meeting, and all or nothing', async () => {
    const review = ok(await request('MeetingAttendance/review/' + id));
    const person = n => review.people.find(p => p.employeeId === base + n);
    const entry = (n, attendanceStatusId, extra = {}) => ({ employeeId: base + n, version: person(n).correction?.version ?? null, sourceToken: person(n).sourceToken, attendanceStatusId, durationMinutes: null, ...extra });
    const reason = 'Roll call sheet signed in the canteen.';
    assert.equal((await users.host.request(`attendance/${id}/review-many`, { reason, confirmed: true, entries: [entry(3, 111)] }, 'PUT')).status, 403);
    assert.equal((await request(`attendance/${id}/review-many`, { reason, confirmed: false, entries: [entry(3, 111)] }, 'PUT')).status, 400);
    const stale = await request(`attendance/${id}/review-many`, { reason, confirmed: true, entries: [entry(3, 111), entry(4, 112, { sourceToken: 'A'.repeat(64) })] }, 'PUT');
    assert.equal(stale.status, 409); assert.match(stale.body.message, /^Roll absent: .*Nothing was saved\.$/);
    assert.equal(sql(`SELECT count(*) FROM "MeetingAttendanceCorrection" WHERE "MeetingOccurrenceId"=${id}`), '0');
    const saved = await request(`attendance/${id}/review-many`, { reason, confirmed: true, entries: [entry(3, 111, { durationMinutes: 0 }), entry(4, 112), entry(1, 115)] }, 'PUT');
    assert.equal(ok(saved), 3); assert.equal(saved.body.message, 'Reviewed attendance saved for 3 people. Original records are retained.');
    assert.equal(sql(`SELECT string_agg("EmployeeId"||':'||"StatusName"||':'||"Reason", ',' ORDER BY "EmployeeId") FROM "MeetingAttendanceCorrection" WHERE "MeetingOccurrenceId"=${id}`),
      `${base + 1}:Excused:${reason},${base + 3}:Present:${reason},${base + 4}:Absent:${reason}`);
  });
}
