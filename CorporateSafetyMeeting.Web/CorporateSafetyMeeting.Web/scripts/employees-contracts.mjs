import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectRoom, eventually } from './room-client.mjs';

export function registerEmployeeTests({ request, sql, authClient, apiUrl, createSeries }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const profile = code => ({ employeeName: 'Directory employee', employeeCode: code, email: 'directory@example.invalid' });
  const temporaryPassword = 'Synthetic-directory-temp-2026!', password = 'Synthetic-directory-personal-2026!';
  let employee, account, member, occurrence;
  const get = async () => ok(await request('employees/' + employee.employeeId));
  async function login(username, pass = password) {
    const user = authClient(); ok(await user.request('auth/session')); ok(await user.request('auth/login', { username, password: pass })); return user;
  }

  test('employees: create trims profile, uses existing table and returns no account secrets', async () => {
    employee = ok(await request('employees', { ...profile(' DIR001 '), employeeName: ' Directory employee ', email: ' directory@example.invalid ', department: ' Safety ', phoneNumber: ' ', employeeId: 31, isActive: false, accountRole: 'Administrator' }));
    assert.notEqual(employee.employeeId, 31); assert.equal(employee.employeeCode, 'DIR001'); assert.equal(employee.employeeName, 'Directory employee');
    assert.equal(employee.email, 'directory@example.invalid'); assert.equal(employee.department, 'Safety'); assert.equal(employee.phoneNumber, null);
    assert.equal(employee.isActive, true); assert.equal(employee.isOwner, false); assert.equal(employee.accountId, null); assert.match(employee.version, /^\d+$/);
    assert.ok(ok(await request('MeetingLookup/employees')).some(e => e.employeeId === employee.employeeId));
    assert.deepEqual(await get(), employee);
    const rows = ok(await request('employees')); assert.ok(rows.some(e => e.employeeId === employee.employeeId));
    assert.ok(!JSON.stringify(rows).match(/passwordHash|lockedUntil|failedAttempts|csrfToken/i));
    assert.equal((await request('employees/2147483647')).status, 404);
  });

  test('employees: invalid input and missing edit versions cannot write', async () => {
    const before = sql('SELECT count(*) FROM "Employees"');
    for (const changes of [{ employeeName: ' ' }, { employeeCode: 'bad code' }, { employeeCode: null }, { email: 'invalid' }, { employeeName: 'x'.repeat(101) }, { phoneNumber: 'x'.repeat(21) }, { department: 'x'.repeat(101) }]) {
      assert.equal((await request('employees', { ...profile('INVALID'), ...changes })).status, 400, JSON.stringify(changes));
    }
    assert.equal(sql('SELECT count(*) FROM "Employees"'), before);
    assert.equal((await request('employees/' + employee.employeeId, profile('CHANGED'), 'PUT')).status, 400);
    assert.equal((await request('employees/' + employee.employeeId + '/archive', {})).status, 400);
    assert.equal((await request('employees', profile('CSRF'), 'POST', { csrf: false })).status, 403);
  });

  test('employees: code uniqueness ignores case and serializes concurrent creates', async () => {
    assert.equal((await request('employees', profile('dir001'))).status, 409);
    const results = await Promise.all(['DIR-RACE','dir-race'].map(code => request('employees', profile(code))));
    assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
    assert.equal(sql(`SELECT count(*) FROM "Employees" WHERE upper("EmployeeCode")='DIR-RACE'`), '1');
  });

  test('employees: edits preserve identity, reject stale versions and protect owner archive', async () => {
    const original = employee;
    employee = ok(await request('employees/' + employee.employeeId, { ...profile('DIR001'), employeeName: 'Updated directory person', version: employee.version }, 'PUT'));
    assert.equal(employee.employeeId, original.employeeId); assert.notEqual(employee.version, original.version);
    for (const [suffix, method, body] of [['','PUT',{ ...profile('STALE'), version: original.version }],['/archive','POST',{ version: original.version }]])
      assert.equal((await request('employees/' + employee.employeeId + suffix, body, method)).status, 409);
    const owner = ok(await request('employees')).find(e => e.isOwner);
    assert.ok(owner); assert.equal((await request('employees/' + owner.employeeId + '/archive', { version: owner.version })).status, 409);
    assert.equal(ok(await request('employees/' + owner.employeeId)).isActive, true);
  });

  test('employees: ordinary employees and organizers cannot read or modify the directory', async () => {
    ok(await request('accounts', { employeeId: employee.employeeId, username: 'directory-user', role: 'Employee', temporaryPassword }));
    member = await login('directory-user', temporaryPassword);
    assert.equal((await member.request('employees')).status, 403);
    ok(await member.request('auth/password', { currentPassword: temporaryPassword, newPassword: password }));
    member = await login('directory-user'); account = ok(await request('accounts')).find(a => a.employeeId === employee.employeeId);
    for (const role of ['Employee','Organizer']) {
      ok(await request('accounts/' + account.id, { role, enabled: true }, 'PUT'));
      member = await login('directory-user');
      for (const [path, body, method] of [['employees',undefined,'GET'],['employees/' + employee.employeeId,undefined,'GET'],['employees',profile('UNAUTHORIZED'),'POST'],['employees/' + employee.employeeId,{ ...profile('UNAUTHORIZED'), version: employee.version },'PUT'],['employees/' + employee.employeeId + '/archive',{ version: employee.version },'POST'],['employees/' + employee.employeeId + '/restore',{ version: employee.version },'POST']])
        assert.equal((await member.request(path, body, method)).status, 403, role + ' ' + path);
    }
    assert.equal((await authClient().request('employees')).status, 401);
  });

  test('employees: archive revokes login and room presence while retaining meeting and attendance history', async () => {
    const series = await createSeries({ title: 'Employee directory access test' });
    occurrence = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'DIR-' + series.meetingSeriesId, occurrenceDate: '2027-11-01', scheduledStartDateTime: '2027-11-01T09:00:00', scheduledEndDateTime: '2027-11-01T10:00:00', meetingStatusId: 82 }));
    ok(await request('MeetingParticipant', { meetingOccurrenceId: occurrence.meetingOccurrenceId, employeeId: employee.employeeId, participantRoleId: 92, invitationStatusId: 101, isRequired: 'Y' }));
    ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: occurrence.meetingOccurrenceId }));
    const room = await connectRoom(apiUrl(), member);
    try {
      await room.join(occurrence.meetingOccurrenceId);
      employee = ok(await request('employees/' + employee.employeeId + '/archive', { version: employee.version }));
      assert.equal(employee.isActive, false); assert.equal(employee.accountEnabled, false);
      await eventually(() => room.closed.includes('AccessRemoved'), 'Archiving must remove an active room member');
      assert.equal((await member.request('MeetingOccurrence')).status, 401);
      assert.equal(sql(`SELECT count(*) FROM "AppSession" WHERE "AccountId"=${account.id}`), '0');
      assert.equal(sql(`SELECT count(*) FROM "MeetingParticipant" WHERE "EmployeeId"=${employee.employeeId} AND "IsDeleted"='N'`), '1');
      assert.equal(sql(`SELECT count(*) FROM "MeetingAttendance" WHERE "EmployeeId"=${employee.employeeId}`), '1');
      assert.equal(sql(`SELECT count(*) FROM "MeetingAttendanceInterval" i JOIN "MeetingAttendance" a ON a."MeetingAttendanceId"=i."MeetingAttendanceId" WHERE a."EmployeeId"=${employee.employeeId} AND i."LeftOn" IS NULL`), '0');
      assert.ok(!ok(await request('MeetingLookup/employees')).some(e => e.employeeId === employee.employeeId));
      assert.equal((await request('employees', profile('dir001'))).status, 409);
      assert.equal((await request('employees/' + employee.employeeId, { ...profile('DIR001'), version: employee.version }, 'PUT')).status, 409);
      assert.equal((await request('accounts/' + account.id, { role: 'Employee', enabled: true }, 'PUT')).status, 400);
    } finally { await room.stop(); }
  });

  test('employees: restore keeps identity and login disabled until explicitly enabled', async () => {
    const id = employee.employeeId;
    employee = ok(await request('employees/' + id + '/restore', { version: employee.version }));
    assert.equal(employee.employeeId, id); assert.equal(employee.isActive, true); assert.equal(employee.accountId, account.id); assert.equal(employee.accountEnabled, false);
    const guest = authClient(); ok(await guest.request('auth/session'));
    assert.equal((await guest.request('auth/login', { username: 'directory-user', password })).status, 401);
    assert.equal((await request('employees/' + id + '/restore', { version: employee.version })).status, 409);
    assert.ok(ok(await request('MeetingLookup/employees')).some(e => e.employeeId === id));
    ok(await request('accounts/' + account.id, { role: 'Employee', enabled: true }, 'PUT'));
    member = await login('directory-user'); ok(await member.request('MeetingOccurrence/' + occurrence.meetingOccurrenceId));
  });

  test('employees: concurrent archive and account changes never leave archived employees enabled', async () => {
    const fresh = ok(await request('employees', profile('DIR-CREATE-RACE')));
    const [archive, create] = await Promise.all([
      request('employees/' + fresh.employeeId + '/archive', { version: fresh.version }),
      request('accounts', { employeeId: fresh.employeeId, username: 'directory-race', role: 'Employee', temporaryPassword })
    ]);
    ok(archive); assert.ok([200,400].includes(create.status), JSON.stringify(create.body));
    const [archived, enabled] = await Promise.all([
      request('employees/' + employee.employeeId + '/archive', { version: employee.version }),
      request('accounts/' + account.id, { role: 'Employee', enabled: true }, 'PUT')
    ]);
    employee = ok(archived); assert.ok([200,400].includes(enabled.status), JSON.stringify(enabled.body));
    assert.equal(sql(`SELECT count(*) FROM "AppAccount" a JOIN "Employees" e ON e."EmployeeId"=a."EmployeeId" WHERE e."IsDeleted"='Y' AND a."Enabled"`), '0');
  });
}
