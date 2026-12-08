import assert from 'node:assert/strict';
import { test } from 'node:test';

export function registerParticipantTests({ sql, request, invalid, createSeries }) {
  let sequence = 0;
  async function meeting() {
    const series = await createSeries({ title: 'Participant contract series' });
    const result = await request('MeetingOccurrence', {
      meetingSeriesId: series.meetingSeriesId, meetingCode: 'PART-' + ++sequence,
      occurrenceDate: '2026-11-02', scheduledStartDateTime: '2026-11-02T10:00:00',
      scheduledEndDateTime: '2026-11-02T11:00:00', meetingStatusId: 82, createdBy: 31
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.data.meetingTitle, 'Participant contract series');
    return result.body.data.meetingOccurrenceId;
  }
  const body = (meetingOccurrenceId, changes = {}) => ({
    meetingOccurrenceId, employeeId: 31, participantRoleId: 92, invitationStatusId: 101,
    attendanceStatusId: null, isRequired: 'Y', remarks: '  Meeting participant  ', createdBy: 31, ...changes
  });
  const list = (id, includeRemoved = false) => request('MeetingParticipant/occurrence/' + id + '?includeRemoved=' + includeRemoved);
  async function fixture() {
    const id = await meeting();
    const result = await request('MeetingParticipant', body(id));
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return { id, participant: result.body.data };
  }

  test('participant lookups use active master IDs and names', async () => {
    for (const [path, expected] of [
      ['participant-roles', [{ id: 91, name: 'Host' }, { id: 92, name: 'Participant' }]],
      ['invitation-statuses', [{ id: 102, name: 'Accepted' }, { id: 101, name: 'Pending' }]],
      ['attendance-statuses', [{ id: 112, name: 'Absent' }, { id: 111, name: 'Present' }]]
    ]) {
      const result = await request('MeetingLookup/' + path);
      assert.equal(result.status, 200); assert.deepEqual(result.body.data, expected);
    }
  });

  test('participant occurrence endpoint validates context and scopes named records', async () => {
    invalid(await list(999999999999), /existing meeting/);
    invalid(await list(0));
    const first = await fixture(); const second = await fixture();
    const result = await list(first.id);
    assert.equal(result.status, 200); assert.equal(result.body.data.length, 1);
    const value = result.body.data[0];
    assert.equal(value.meetingOccurrenceId, first.id);
    assert.equal(value.employeeName, 'Test employee'); assert.equal(value.employeeCode, 'CONTRACT31');
    assert.equal(value.meetingTitle, 'Participant contract series'); assert.match(value.meetingCode, /^PART-/);
    assert.equal(value.participantRoleName, 'Participant'); assert.equal(value.invitationStatusName, 'Pending');
    assert.equal(value.attendanceStatusName, null); assert.equal(value.remarks, 'Meeting participant');
    assert.notEqual(value.meetingParticipantId, second.participant.meetingParticipantId);
    assert.deepEqual((await request('MeetingParticipant/' + value.meetingParticipantId)).body.data, value);
  });

  for (const [name, changes, message] of [
    ['missing occurrence', { meetingOccurrenceId: 999999999999 }, /existing meeting/],
    ['zero employee', { employeeId: 0 }, /EmployeeId/],
    ['missing employee', { employeeId: 99999 }, /active employee/],
    ['deleted employee', { employeeId: 32 }, /active employee/],
    ['missing role', { participantRoleId: 99999 }, /active participant role/],
    ['retired role', { participantRoleId: 93 }, /active participant role/],
    ['missing invitation', { invitationStatusId: 99999 }, /active invitation/],
    ['retired invitation', { invitationStatusId: 103 }, /active invitation/],
    ['retired attendance', { attendanceStatusId: 113 }, /active attendance/],
    ['missing attendance', { attendanceStatusId: 99999 }, /active attendance/],
    ['invalid flag', { isRequired: 'X' }, /Y or N/],
    ['long remarks', { remarks: 'x'.repeat(501) }, /500/],
  ]) test('participant rejects ' + name + ' without insertion', async () => {
    const id = await meeting();
    invalid(await request('MeetingParticipant', body(id, changes)), message);
    assert.equal((await list(id, true)).body.data.length, 0);
  });

  test('participant edits preserve identity/creation and use the signed-in modifying employee', async () => {
    const { id, participant } = await fixture();
    const path = 'MeetingParticipant/' + participant.meetingParticipantId;
    invalid(await request(path, body(id, { employeeId: 33, modifiedBy: 33 }), 'PUT'), /cannot be changed/);
    const anotherMeeting = await meeting();
    invalid(await request(path, body(anotherMeeting, { modifiedBy: 33 }), 'PUT'), /cannot be changed/);
    assert.deepEqual((await request(path)).body.data, participant);
    const update = await request(path, body(id, { createdBy: 33, modifiedBy: 33, participantRoleId: 91,
      invitationStatusId: 102, attendanceStatusId: 111, remarks: '  Updated  ', isRequired: 'N' }), 'PUT');
    assert.equal(update.status, 200);
    const saved = (await request(path)).body.data;
    assert.equal(saved.createdBy, 31); assert.equal(saved.createdOn, participant.createdOn);
    assert.equal(saved.modifiedBy, 31); assert.equal(saved.participantRoleName, 'Host');
    assert.equal(saved.invitationStatusName, 'Accepted'); assert.equal(saved.attendanceStatusName, 'Present');
    assert.equal(saved.isRequired, 'N'); assert.equal(saved.remarks, 'Updated');
    assert.equal((await request(path, body(id, { modifiedBy: 33, remarks: '  ' }), 'PUT')).status, 200);
    assert.equal((await request(path)).body.data.remarks, null);
  });

  test('explicit removal/restoration preserves history and never reinserts the employee', async () => {
    const { id, participant } = await fixture();
    const key = participant.meetingParticipantId; const path = 'MeetingParticipant/' + key;
    sql('UPDATE "MeetingParticipant" SET "JoinTime" = \'2026-11-02 10:03:00\', "LeaveTime" = \'2026-11-02 10:57:00\', "AttendanceStatusId" = 111 WHERE "MeetingParticipantId" = ' + key);
    assert.equal((await request(path + '?deletedBy=33', undefined, 'DELETE')).status, 200);
    assert.equal((await list(id)).body.data.length, 0);
    assert.equal((await request(path)).status, 404);
    const removed = (await list(id, true)).body.data[0];
    assert.equal(removed.deletedBy, 31); assert.ok(removed.deletedOn); assert.equal(removed.isDeleted, 'Y');
    const duplicate = await request('MeetingParticipant', body(id));
    assert.equal(duplicate.status, 409); assert.match(duplicate.body.message, /Restore/);
    assert.equal((await request(path, body(id, { modifiedBy: 31 }), 'PUT')).status, 404);
    const restored = await request(path + '/restore', { modifiedBy: 31 });
    assert.equal(restored.status, 200);
    const value = restored.body.data;
    assert.equal(value.meetingParticipantId, key); assert.equal(value.createdBy, participant.createdBy);
    assert.equal(value.createdOn, participant.createdOn); assert.equal(value.joinTime, '2026-11-02T10:03:00');
    assert.equal(value.leaveTime, '2026-11-02T10:57:00'); assert.equal(value.attendanceStatusId, 111);
    assert.equal(value.deletedOn, removed.deletedOn); assert.equal(value.modifiedBy, 31);
    assert.equal((await list(id, true)).body.data.length, 1);
    assert.equal((await request(path + '/restore', { modifiedBy: 31 })).status, 409);
    assert.equal((await request('MeetingParticipant', body(id))).status, 409);
  });

  test('participant audit clocks remain UTC despite a different database timezone', async () => {
    const { id, participant } = await fixture();
    assert.ok(Math.abs(Date.now() - Date.parse(participant.createdOn + 'Z')) < 15000);
    const path = 'MeetingParticipant/' + participant.meetingParticipantId;
    await request(path, body(id, { modifiedBy: 33 }), 'PUT');
    assert.ok(Math.abs(Date.now() - Date.parse((await request(path)).body.data.modifiedOn + 'Z')) < 15000);
    await request(path + '?deletedBy=33', undefined, 'DELETE');
    assert.ok(Math.abs(Date.now() - Date.parse((await list(id, true)).body.data[0].deletedOn + 'Z')) < 15000);
  });

  test('retired historical selections remain readable and can be kept during edits/restoration', async () => {
    const { id, participant } = await fixture();
    const key = participant.meetingParticipantId; const path = 'MeetingParticipant/' + key;
    sql('UPDATE "MeetingParticipant" SET "ParticipantRoleId" = 93, "InvitationStatusId" = 103, "AttendanceStatusId" = 113 WHERE "MeetingParticipantId" = ' + key);
    const history = (await request(path)).body.data;
    assert.equal(history.participantRoleName, 'Retired role');
    assert.equal((await request(path, body(id, { participantRoleId: 93, invitationStatusId: 103, attendanceStatusId: 113, modifiedBy: 33 }), 'PUT')).status, 200);
    await request(path + '?deletedBy=33', undefined, 'DELETE');
    assert.equal((await request(path + '/restore', { modifiedBy: 33 })).status, 200);
    assert.equal((await request(path)).body.data.participantRoleId, 93);
  });

  test('concurrent participant creates/restores leave one original record', async () => {
    const id = await meeting();
    const results = await Promise.all(Array.from({ length: 4 }, () => request('MeetingParticipant', body(id))));
    assert.deepEqual(results.map(value => value.status).sort(), [200, 409, 409, 409]);
    const participant = (await list(id)).body.data[0];
    const path = 'MeetingParticipant/' + participant.meetingParticipantId;
    await request(path + '?deletedBy=33', undefined, 'DELETE');
    const restored = await Promise.all([request(path + '/restore', { modifiedBy: 33 }), request(path + '/restore', { modifiedBy: 33 })]);
    assert.deepEqual(restored.map(value => value.status).sort(), [200, 409]);
    assert.equal((await list(id, true)).body.data.length, 1);
    assert.equal((await request('MeetingParticipant/999999999999/restore', { modifiedBy: 31 })).status, 404);
  });
}
