import assert from 'node:assert/strict';
import { test } from 'node:test';

export function registerAccountsTests({ request, sql, authClient }) {
  const temporaryPassword = 'Synthetic-temporary-2026!';
  const password = 'Synthetic-personal-2026!';
  const users = new Map(); let owned, foreign, ownSchedule, recurrence;
  const ok = result => { assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body.data; };
  const seriesBody = { title: 'Owned shared series', meetingCodePrefix: 'SHAREDACCESS', meetingTypeId: 21, meetingModeId: 11, isRecurring: 'Y', isActive: 'Y', createdBy: 31 };
  async function login(name, pass = password) {
    const client = authClient(); await client.request('auth/session');
    ok(await client.request('auth/login', { username: name, password: pass })); return client;
  }
  async function createOccurrence(seriesId) {
    return ok(await request('MeetingOccurrence', { meetingSeriesId: seriesId, meetingCode: 'ACCESS-' + seriesId,
      occurrenceDate: '2027-04-01', scheduledStartDateTime: '2027-04-01T09:00:00', scheduledEndDateTime: '2027-04-01T10:00:00', meetingStatusId: 82 }));
  }
  async function add(id, employeeId, participantRoleId = 92) {
    return ok(await request('MeetingParticipant', { meetingOccurrenceId: id, employeeId, participantRoleId, invitationStatusId: 101, isRequired: 'Y' }));
  }

  test('shared accounts: provisioning requires active employees, unique names and employee mappings', async () => {
    sql(`INSERT INTO "Employees" ("EmployeeId", "EmployeeName", "EmployeeCode", "Email", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (201,'Organizer One','SHARED201','201@example.invalid','N'), (202,'Host Two','SHARED202','202@example.invalid','N'),
      (203,'Participant Three','SHARED203','203@example.invalid','N'), (204,'Organizer Four','SHARED204','204@example.invalid','N');
      INSERT INTO "ParticipantRoleMaster" ("ParticipantRoleId", "RoleName", "IsDeleted") OVERRIDING SYSTEM VALUE VALUES (94,'Co Host','N');`);
    for (const [employeeId, role] of [[201,'Organizer'],[202,'Employee'],[203,'Employee'],[204,'Organizer']]) {
      const username = 'shared-' + employeeId;
      ok(await request('accounts', { employeeId, username, role, temporaryPassword }));
      const client = await login(username, temporaryPassword);
      assert.equal(ok(await client.request('auth/session')).user.mustChangePassword, true);
      for (const path of ['MeetingOccurrence', 'MeetingSeries', 'accounts', 'MeetingLookup/employees']) assert.equal((await client.request(path)).status, 403, path);
      assert.equal((await client.request('auth/password', { currentPassword: temporaryPassword, newPassword: temporaryPassword })).status, 400);
      ok(await client.request('auth/password', { currentPassword: temporaryPassword, newPassword: password }));
      assert.equal((await client.request('MeetingOccurrence')).status, 401);
      users.set(employeeId, await login(username));
    }
    assert.equal((await request('accounts', { employeeId: 201, username: 'another-name', role: 'Employee', temporaryPassword })).status, 409);
    assert.equal((await request('accounts', { employeeId: 33, username: 'SHARED-201', role: 'Employee', temporaryPassword })).status, 409);
    assert.equal((await request('accounts', { employeeId: 32, username: 'inactive', role: 'Employee', temporaryPassword })).status, 400);
    assert.equal((await request('accounts', { employeeId: 33, username: 'escalate', role: 'Administrator', temporaryPassword })).status, 400);
    const rows = ok(await request('accounts')); assert.equal(rows.length, 5);
    assert.ok(!JSON.stringify(rows).match(/PasswordHash|LockedUntil|FailedAttempts|Synthetic-/i));
    assert.equal(sql('SELECT "Role" FROM "AppAccount" WHERE "Id" = 1'), 'Administrator');
  });
  test('shared accounts: organizers own their series and all list APIs exclude unrelated resources', async () => {
    const organizer = users.get(201), other = users.get(204);
    const series = ok(await organizer.request('MeetingSeries', seriesBody));
    const otherSeries = ok(await other.request('MeetingSeries', { ...seriesBody, title: 'Other organizer series' }));
    assert.equal(sql(`SELECT "CreatedBy" FROM "MeetingSeries" WHERE "MeetingSeriesId" = ${series.meetingSeriesId}`), '201');
    owned = await createOccurrence(series.meetingSeriesId); foreign = await createOccurrence(otherSeries.meetingSeriesId);
    ownSchedule = ok(await organizer.request('MeetingSchedule', { meetingSeriesId: series.meetingSeriesId, startDate: '2027-04-01', startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Asia/Kolkata', onlineMeetingEnabled: 'Y' }));
    recurrence = ok(await organizer.request('MeetingRecurrence', { meetingSeriesId: series.meetingSeriesId, recurrenceFrequencyId: 71, repeatInterval: 1, recurrenceEndType: 'Occurrences', totalOccurrences: 1 }));
    for (const [path, id] of [['MeetingSeries',series.meetingSeriesId],['MeetingSchedule',ownSchedule.meetingScheduleId],['MeetingRecurrence',recurrence.meetingRecurrenceId],['MeetingOccurrence',owned.meetingOccurrenceId]]) {
      const rows = ok(await organizer.request(path)); assert.equal(rows.length, 1, path);
      assert.equal((await other.request(path + '/' + id)).status, 404, path);
      assert.equal((await other.request(path + '/' + id, {}, 'DELETE')).status, 404, path);
    }
    assert.equal((await organizer.request('MeetingOccurrence/' + foreign.meetingOccurrenceId + '/history')).status, 404);
    assert.equal((await organizer.request('MeetingOccurrence/generate/' + otherSeries.meetingSeriesId, {})).status, 404);
    ok(await organizer.request('MeetingOccurrence/generate/' + series.meetingSeriesId, {}));
    assert.equal((await organizer.request('MeetingSchedule/' + ownSchedule.meetingScheduleId, { ...ownSchedule, meetingSeriesId: otherSeries.meetingSeriesId }, 'PUT')).status, 404);
    assert.equal((await organizer.request('MeetingRecurrence/' + recurrence.meetingRecurrenceId, { ...recurrence, meetingSeriesId: otherSeries.meetingSeriesId }, 'PUT')).status, 404);
    const participant = await add(owned.meetingOccurrenceId, 203);
    assert.equal(ok(await organizer.request('MeetingParticipant')).length, 1);
    assert.equal(ok(await other.request('MeetingParticipant')).length, 0);
    for (const path of ['MeetingParticipant/' + participant.meetingParticipantId, 'MeetingParticipant/occurrence/' + owned.meetingOccurrenceId])
      assert.equal((await other.request(path)).status, 404);
    assert.equal((await other.request('MeetingParticipant/' + participant.meetingParticipantId, {}, 'DELETE')).status, 404);
    assert.equal((await other.request('MeetingParticipant/' + participant.meetingParticipantId + '/restore', {})).status, 404);
  });
  test('shared accounts: participants see assigned meetings without planning, roster or lifecycle privileges', async () => {
    const employee = users.get(203);
    const rows = ok(await employee.request('MeetingOccurrence')); assert.equal(rows.length, 1);
    assert.equal(rows[0].meetingOccurrenceId, owned.meetingOccurrenceId); assert.deepEqual(rows[0].allowedActions, []);
    assert.equal(rows[0].canManageParticipants, false);
    ok(await employee.request('MeetingOccurrence/' + owned.meetingOccurrenceId + '/history'));
    assert.equal((await employee.request('MeetingOccurrence/' + foreign.meetingOccurrenceId)).status, 404);
    for (const name of ['Start','End','Cancel','Reschedule']) {
      const body = { meetingOccurrenceId: owned.meetingOccurrenceId, cancellationReason: 'Denied', scheduledStartDateTime: '2027-05-01T09:00:00', scheduledEndDateTime: '2027-05-01T10:00:00' };
      assert.equal((await employee.request('MeetingOccurrence/' + name + 'Meeting', body)).status, 403, name);
    }
    for (const path of ['accounts','MeetingSeries','MeetingSchedule','MeetingRecurrence','MeetingParticipant','MeetingLookup/employees','MeetingAgenda','MeetingAttendance','MeetingMinutes']) {
      assert.equal((await employee.request(path)).status, 403, path);
      assert.equal((await employee.request(path, {})).status, 403, path);
    }
    assert.equal((await employee.request('MeetingOccurrence/' + owned.meetingOccurrenceId, {}, 'DELETE')).status, 403);
  });
  for (const [name, roleId] of [['Host',91],['Co Host',94]]) test(`shared accounts: assigned ${name} controls start/end only and revoked assignments take effect`, async () => {
    const meeting = await createOccurrence(ok(await request('MeetingSeries', seriesBody)).meetingSeriesId);
    const participant = await add(meeting.meetingOccurrenceId, 202, roleId); const host = users.get(202);
    const detail = ok(await host.request('MeetingOccurrence/' + meeting.meetingOccurrenceId));
    assert.deepEqual(detail.allowedActions, ['start']); assert.equal(detail.canManageParticipants, false);
    assert.equal((await host.request('MeetingOccurrence/CancelMeeting', { meetingOccurrenceId: meeting.meetingOccurrenceId, cancellationReason: 'Denied' })).status, 403);
    ok(await request('MeetingParticipant/' + participant.meetingParticipantId, undefined, 'DELETE'));
    assert.equal((await host.request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: meeting.meetingOccurrenceId })).status, 404);
    ok(await request('MeetingParticipant/' + participant.meetingParticipantId + '/restore', {}));
    sql(`UPDATE "ParticipantRoleMaster" SET "IsDeleted" = 'Y' WHERE "ParticipantRoleId" = ${roleId}`);
    assert.equal((await host.request('MeetingOccurrence/' + meeting.meetingOccurrenceId)).status, 404);
    sql(`UPDATE "ParticipantRoleMaster" SET "IsDeleted" = 'N' WHERE "ParticipantRoleId" = ${roleId}`);
    ok(await host.request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: meeting.meetingOccurrenceId }));
    ok(await host.request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: meeting.meetingOccurrenceId }));
    assert.equal(sql(`SELECT "ModifiedBy" FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId" = ${meeting.meetingOccurrenceId}`), '202');
  });
  test('shared accounts: organizer may reschedule/cancel owned occurrences but cannot grant workspace roles', async () => {
    const organizer = users.get(201);
    ok(await organizer.request('MeetingOccurrence/RescheduleMeeting', { meetingOccurrenceId: owned.meetingOccurrenceId, scheduledStartDateTime: '2027-04-02T09:00:00', scheduledEndDateTime: '2027-04-02T10:00:00' }));
    ok(await organizer.request('MeetingOccurrence/CancelMeeting', { meetingOccurrenceId: owned.meetingOccurrenceId, cancellationReason: 'Owner decision' }));
    assert.equal((await organizer.request('accounts', { employeeId: 33, username: 'unauthorized', role: 'Organizer', temporaryPassword })).status, 403);
    assert.equal((await organizer.request('accounts')).status, 403);
  });
  test('shared accounts: access changes and resets revoke sessions; owner identity is protected', async () => {
    const accounts = ok(await request('accounts')); const target = accounts.find(x => x.employeeId === 204); const employee = users.get(204);
    ok(await request('accounts/' + target.id, { role: 'Employee', enabled: false }, 'PUT'));
    assert.equal((await employee.request('MeetingOccurrence')).status, 401);
    const guest = authClient(); await guest.request('auth/session');
    assert.equal((await guest.request('auth/login', { username: target.username, password })).status, 401);
    ok(await request('accounts/' + target.id, { role: 'Employee', enabled: true }, 'PUT'));
    const active = await login(target.username);
    assert.equal((await active.request('MeetingSeries')).status, 403);
    ok(await request('accounts/' + target.id + '/reset-password', { temporaryPassword }));
    assert.equal((await active.request('MeetingOccurrence')).status, 401);
    const reset = await login(target.username, temporaryPassword);
    assert.equal((await reset.request('MeetingOccurrence')).status, 403);
    assert.equal(ok(await reset.request('auth/session')).user.mustChangePassword, true);
    for (const [path, body, method] of [['accounts/1',{ role: 'Employee', enabled: false },'PUT'],['accounts/1/reset-password',{ temporaryPassword },'POST']])
      assert.equal((await request(path, body, method)).status, 409);
    assert.equal((await request('accounts/' + target.id, { role: 'Employee' }, 'PUT')).status, 400);
    assert.equal((await request('accounts/' + target.id, { role: 'Employee', enabled: false }, 'PUT', { csrf: false })).status, 403);
    assert.equal((await authClient().request('accounts')).status, 401);
  });
}
