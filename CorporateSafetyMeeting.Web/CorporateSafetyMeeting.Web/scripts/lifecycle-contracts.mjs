import assert from 'node:assert/strict';
import { test } from 'node:test';

export function registerLifecycleTests({ request, sql, createSeries }) {
  const states = { Draft: 81, Scheduled: 82, Active: 83, Completed: 84, Cancelled: 85, Closed: 86 };
  async function fixture(state = 'Scheduled') {
    const series = await createSeries({ title: 'Lifecycle verification', meetingCodePrefix: 'LIFE' });
    const body = { meetingSeriesId: series.meetingSeriesId, meetingCode: 'LIFE-' + series.meetingSeriesId,
      occurrenceDate: '2027-02-01', scheduledStartDateTime: '2027-02-01T09:00:00', scheduledEndDateTime: '2027-02-01T10:00:00',
      meetingStatusId: states[state === 'Draft' ? 'Draft' : 'Scheduled'], physicalLocation: 'Original room', createdBy: 31 };
    const response = await request('MeetingOccurrence', body);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    const id = response.body.data.meetingOccurrenceId;
    if (!['Draft', 'Scheduled'].includes(state)) sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId" = ${states[state]},
      "ActualStartDateTime" = ${['Active', 'Completed', 'Closed'].includes(state) ? "(now() AT TIME ZONE 'UTC') - interval '5 minutes'" : 'NULL'},
      "ActualEndDateTime" = ${['Completed', 'Closed'].includes(state) ? "(now() AT TIME ZONE 'UTC') - interval '1 minute'" : 'NULL'},
      "CancelledBy" = ${state === 'Cancelled' ? 31 : 'NULL'},
      "CancelledOn" = ${state === 'Cancelled' ? "(now() AT TIME ZONE 'UTC')" : 'NULL'},
      "CancellationReason" = ${state === 'Cancelled' ? "'Historical reason'" : 'NULL'} WHERE "MeetingOccurrenceId" = ${id}`);
    return { id, body, series };
  }
  const get = async id => (await request('MeetingOccurrence/' + id)).body.data;
  const history = async id => (await request(`MeetingOccurrence/${id}/history`)).body.data;
  const action = (name, id, extras = {}) => request('MeetingOccurrence/' + name + 'Meeting', { meetingOccurrenceId: id,
    ...(name === 'Cancel' ? { cancellationReason: '  No longer needed  ', cancelledBy: 33 } : {}),
    ...(name === 'Reschedule' ? { scheduledStartDateTime: '2027-02-02T09:30:00', scheduledEndDateTime: '2027-02-02T10:30:00' } : {}),
    ...extras });
  const allowed = { Start: ['Scheduled'], End: ['Active'], Cancel: ['Draft', 'Scheduled'], Reschedule: ['Draft', 'Scheduled'] };

  for (const state of Object.keys(states)) for (const name of Object.keys(allowed)) {
    test(`lifecycle ${state}: ${name} ${allowed[name].includes(state) ? 'succeeds' : 'is rejected without changes'}`, async () => {
      const { id } = await fixture(state); const before = await get(id);
      const result = await action(name, id);
      if (!allowed[name].includes(state)) {
        assert.equal(result.status, 409, JSON.stringify(result.body));
        assert.deepEqual(await get(id), before); assert.equal((await history(id)).length, 0); return;
      }
      assert.equal(result.status, 200, JSON.stringify(result.body));
      const saved = await get(id); const events = await history(id);
      assert.equal(saved.meetingStatusId, states[{ Start: 'Active', End: 'Completed', Cancel: 'Cancelled', Reschedule: 'Scheduled' }[name]]);
      assert.equal(saved.modifiedBy, 31); assert.equal(saved.createdBy, before.createdBy); assert.equal(saved.createdOn, before.createdOn);
      assert.ok(Math.abs(Date.now() - Date.parse(saved.modifiedOn + 'Z')) < 15000, 'UTC clock survives non-UTC DB timezone');
      assert.equal(events.length, 1); assert.equal(events[0].changedBy, 31); assert.equal(events[0].changedByName, 'Test employee');
      assert.equal(events[0].oldValue.MeetingStatusId, states[state]); assert.equal(events[0].newValue.MeetingStatusId, saved.meetingStatusId);
      assert.equal(events[0].changedOn, saved.modifiedOn);
      if (name === 'Start') { assert.equal(saved.actualStartDateTime, saved.modifiedOn); assert.deepEqual(saved.allowedActions, ['end']); }
      if (name === 'End') { assert.equal(saved.actualStartDateTime, before.actualStartDateTime); assert.equal(saved.actualEndDateTime, saved.modifiedOn); }
      if (name === 'Cancel') { assert.equal(saved.cancelledBy, 31); assert.equal(saved.cancellationReason, 'No longer needed'); assert.equal(saved.cancelledOn, saved.modifiedOn); }
      if (name === 'Reschedule') { assert.equal(saved.physicalLocation, before.physicalLocation); assert.equal(saved.occurrenceDate, '2027-02-02'); }
    });
  }

  test('lifecycle validates IDs, reasons, local times, lengths and missing records', async () => {
    for (const name of Object.keys(allowed)) {
      assert.equal((await action(name, 0)).status, 400);
      assert.equal((await action(name, -1)).status, 400);
      assert.equal((await action(name, 999999999999)).status, 404);
    }
    const { id } = await fixture(); const before = await get(id);
    for (const cancellationReason of ['', '   ', 'x'.repeat(501)]) assert.equal((await action('Cancel', id, { cancellationReason })).status, 400);
    for (const extras of [
      { scheduledStartDateTime: '2027-02-02T09:30:00Z' }, { scheduledEndDateTime: '2027-02-02T09:00:00' },
      { scheduledEndDateTime: '2027-02-02T09:30:00' }, { physicalLocation: 'x'.repeat(301) }
    ]) assert.equal((await action('Reschedule', id, extras)).status, 400);
    assert.deepEqual(await get(id), before); assert.equal((await history(id)).length, 0);
    assert.equal((await request('MeetingOccurrence/999999999999/history')).status, 404);
  });

  test('missing target master or inconsistent old timestamps never clears history', async () => {
    const { id } = await fixture(); const before = await get(id);
    sql('UPDATE "MeetingStatusMaster" SET "IsDeleted" = \'Y\' WHERE "MeetingStatusId" = 83');
    try { assert.equal((await action('Start', id)).status, 400); assert.deepEqual(await get(id), before); }
    finally { sql('UPDATE "MeetingStatusMaster" SET "IsDeleted" = \'N\' WHERE "MeetingStatusId" = 83'); }
    sql(`UPDATE "MeetingOccurrence" SET "ActualStartDateTime" = '2026-10-01 10:00:00' WHERE "MeetingOccurrenceId" = ${id}`);
    const inconsistent = await get(id); assert.deepEqual(inconsistent.allowedActions, []);
    assert.equal((await action('Reschedule', id)).status, 409); assert.equal((await action('Start', id)).status, 409);
    assert.deepEqual(await get(id), inconsistent);
  });

  test('rescheduling preserves identity, supports explicit location clearing and rejects occupied dates', async () => {
    const { id, body } = await fixture();
    assert.equal((await action('Reschedule', id, { physicalLocation: null })).status, 200);
    assert.equal((await get(id)).physicalLocation, null);
    assert.equal((await action('Reschedule', id)).status, 400, 'No-op reschedule is not recorded');
    const otherDay = { occurrenceDate: '2027-02-03', scheduledStartDateTime: '2027-02-03T09:00:00', scheduledEndDateTime: '2027-02-03T10:00:00' };
    const another = await request('MeetingOccurrence', { ...body, ...otherDay, meetingCode: body.meetingCode + '-2' });
    assert.equal(another.status, 200);
    const otherId = another.body.data.meetingOccurrenceId; await action('Cancel', otherId);
    assert.equal((await action('Reschedule', id, { scheduledStartDateTime: otherDay.scheduledStartDateTime,
      scheduledEndDateTime: otherDay.scheduledEndDateTime })).status, 409);
    assert.equal((await get(id)).occurrenceDate, '2027-02-02');
    assert.equal((await history(id)).length, 1);
  });

  test('general create/update/delete cannot bypass lifecycle rules or erase completed records', async () => {
    const { id, body } = await fixture();
    for (const state of ['Active', 'Completed', 'Cancelled', 'Closed']) {
      assert.equal((await request('MeetingOccurrence', { ...body, meetingCode: body.meetingCode + state, meetingStatusId: states[state] })).status, 400);
      assert.equal((await request('MeetingOccurrence/' + id, { ...body, meetingStatusId: states[state] }, 'PUT')).status, 409);
    }
    assert.equal((await request('MeetingOccurrence/' + id, { ...body, meetingSeriesId: 51 }, 'PUT')).status, 409);
    assert.equal((await request('MeetingOccurrence/' + id, undefined, 'DELETE')).status, 409);
    await action('Start', id); await action('End', id); const ended = await get(id);
    assert.equal((await request('MeetingOccurrence/' + id, body, 'PUT')).status, 409);
    assert.equal((await request('MeetingOccurrence/' + id, undefined, 'DELETE')).status, 409);
    assert.deepEqual(await get(id), ended);
    const draft = await fixture('Draft'); assert.equal((await request('MeetingOccurrence/' + draft.id, undefined, 'DELETE')).status, 200);
  });

  test('simultaneous start/start and start/cancel produce one transition and one audit event', async () => {
    for (const pair of [['Start', 'Start'], ['Start', 'Cancel']]) {
      const { id } = await fixture(); const results = await Promise.all(pair.map(name => action(name, id)));
      assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
      assert.equal((await history(id)).length, 1);
      const meeting = await get(id);
      if (meeting.statusName === 'Active') assert.equal(meeting.cancelledOn, null);
      else assert.equal(meeting.actualStartDateTime, null);
    }
  });

  test('rescheduling and generation serialize the destination date without creating duplicates', async () => {
    const { id, body, series } = await fixture();
    assert.equal((await request('MeetingSeries/' + series.meetingSeriesId, { ...series, isRecurring: 'Y', createdBy: 31 }, 'PUT')).status, 200);
    const schedule = await request('MeetingSchedule', { meetingSeriesId: series.meetingSeriesId, startDate: '2027-02-02',
      startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Asia/Kolkata', onlineMeetingEnabled: 'Y' });
    assert.equal(schedule.status, 200);
    const recurrence = await request('MeetingRecurrence', { meetingSeriesId: series.meetingSeriesId, recurrenceFrequencyId: 71,
      repeatInterval: 1, recurrenceEndType: 'Occurrences', totalOccurrences: 1 });
    assert.equal(recurrence.status, 200);
    const [moved, generated] = await Promise.all([action('Reschedule', id), request(`MeetingOccurrence/generate/${series.meetingSeriesId}?meetingScheduleId=${schedule.body.data.meetingScheduleId}`, {})]);
    assert.equal(generated.status, 200, JSON.stringify(generated.body)); assert.ok([200, 409].includes(moved.status));
    assert.equal(sql(`SELECT count(*) FROM "MeetingOccurrence" WHERE "MeetingSeriesId" = ${series.meetingSeriesId} AND "OccurrenceDate" = '2027-02-02'`), '1');
    assert.equal((await get(id)).meetingCode, body.meetingCode);
  });

  test('anonymous callers cannot invoke lifecycle actions or read their audit history', async () => {
    for (const name of Object.keys(allowed)) assert.equal((await request('MeetingOccurrence/' + name + 'Meeting', { meetingOccurrenceId: 1 }, 'POST', { cookies: false })).status, 401);
    assert.equal((await request('MeetingOccurrence/1/history', undefined, 'GET', { cookies: false })).status, 401);
  });

  test('generation retains a rescheduled original slot and cannot recreate it as another occurrence', async () => {
    const { id, series, body } = await fixture();
    const schedule = await request('MeetingSchedule', { meetingSeriesId: series.meetingSeriesId, startDate: '2027-02-01',
      startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Asia/Kolkata', onlineMeetingEnabled: 'Y' });
    assert.equal(schedule.status, 200); assert.equal((await action('Reschedule', id)).status, 200);
    const generated = await request(`MeetingOccurrence/generate/${series.meetingSeriesId}?meetingScheduleId=${schedule.body.data.meetingScheduleId}`, {});
    assert.equal(generated.status, 200); assert.equal(generated.body.data, 0);
    assert.equal((await request('MeetingOccurrence', { ...body, meetingCode: body.meetingCode + '-new' })).status, 409);
    assert.equal(sql(`SELECT count(*) FROM "MeetingOccurrence" WHERE "MeetingSeriesId" = ${series.meetingSeriesId}`), '1');
    assert.equal((await action('Reschedule', id, { scheduledStartDateTime: body.scheduledStartDateTime,
      scheduledEndDateTime: body.scheduledEndDateTime })).status, 200, 'The original occurrence can return to its own reserved date');
  });

  test('inactive series cannot start or reschedule, but can be cancelled and active meetings can end', async () => {
    for (const state of ['Scheduled', 'Active']) {
      const { id, series } = await fixture(state);
      await request('MeetingSeries/' + series.meetingSeriesId, undefined, 'DELETE');
      if (state === 'Scheduled') {
        assert.deepEqual((await get(id)).allowedActions, ['cancel']);
        assert.equal((await action('Start', id)).status, 409); assert.equal((await action('Reschedule', id)).status, 409);
        assert.equal((await action('Cancel', id)).status, 200);
      } else assert.equal((await action('End', id)).status, 200);
    }
  });

  test('ending closes only open attendance with one UTC end clock; future joins reject atomically', async () => {
    const { id } = await fixture('Active');
    sql(`INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId", "EmployeeId", "AttendanceStatusId", "JoinTime", "LeaveTime", "DurationMinutes") VALUES
      (${id}, 31, 111, (now() AT TIME ZONE 'UTC') - interval '3 minutes', NULL, NULL),
      (${id}, 33, 111, (now() AT TIME ZONE 'UTC') - interval '4 minutes', (now() AT TIME ZONE 'UTC') - interval '2 minutes', 2),
      (${id}, 32, 112, NULL, NULL, NULL)`);
    const closed = sql(`SELECT "LeaveTime" FROM "MeetingAttendance" WHERE "MeetingOccurrenceId" = ${id} AND "EmployeeId" = 33`);
    assert.equal((await action('End', id)).status, 200);
    assert.equal(sql(`SELECT a."LeaveTime" = m."ActualEndDateTime" FROM "MeetingAttendance" a JOIN "MeetingOccurrence" m USING ("MeetingOccurrenceId") WHERE a."MeetingOccurrenceId" = ${id} AND a."EmployeeId" = 31`), 't');
    assert.equal(sql(`SELECT "DurationMinutes" FROM "MeetingAttendance" WHERE "MeetingOccurrenceId" = ${id} AND "EmployeeId" = 31`), '3');
    assert.equal(sql(`SELECT "LeaveTime" FROM "MeetingAttendance" WHERE "MeetingOccurrenceId" = ${id} AND "EmployeeId" = 33`), closed);
    assert.equal(sql(`SELECT "LeaveTime" IS NULL FROM "MeetingAttendance" WHERE "MeetingOccurrenceId" = ${id} AND "EmployeeId" = 32`), 't');
    assert.equal((await action('End', id)).status, 409);
    const future = await fixture('Active');
    sql(`INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId", "EmployeeId", "AttendanceStatusId", "JoinTime") VALUES (${future.id}, 31, 111, (now() AT TIME ZONE 'UTC') + interval '1 hour')`);
    assert.equal((await action('End', future.id)).status, 409); assert.equal((await get(future.id)).statusName, 'Active');
    assert.equal((await history(future.id)).length, 0);
  });

  test('attendance endpoints cannot add or reopen attendance after completion, including racing mark/end', async () => {
    const { id } = await fixture('Active');
    const body = { meetingOccurrenceId: id, employeeId: 31, attendanceStatusId: 111 };
    const [marked, ended] = await Promise.all([request('MeetingAttendance/mark', body), action('End', id)]);
    assert.equal(ended.status, 200); assert.ok([200, 409].includes(marked.status));
    assert.equal(sql(`SELECT count(*) FROM "MeetingAttendance" WHERE "MeetingOccurrenceId" = ${id} AND "JoinTime" IS NOT NULL AND "LeaveTime" IS NULL`), '0');
    assert.equal((await request('MeetingAttendance/mark', body)).status, 409);
    assert.equal((await request('MeetingAttendance', body)).status, 409);
    assert.equal((await request(`MeetingAttendance/leave?meetingOccurrenceId=${id}&employeeId=31`, {})).status, 409);
    if (marked.status === 200) {
      const key = marked.body.data.meetingAttendanceId;
      assert.equal((await request('MeetingAttendance/' + key, body, 'PUT')).status, 409);
      assert.equal((await request('MeetingAttendance/' + key, undefined, 'DELETE')).status, 409);
    }
  });

  test('attendance marking is duplicate-safe and a repeated leave preserves its original clock', async () => {
    const { id } = await fixture('Active'); const body = { meetingOccurrenceId: id, employeeId: 31, attendanceStatusId: 111 };
    const marked = await Promise.all([request('MeetingAttendance/mark', body), request('MeetingAttendance/mark', body)]);
    assert.ok(marked.every(result => result.status === 200));
    assert.equal(marked[0].body.data.meetingAttendanceId, marked[1].body.data.meetingAttendanceId);
    const leave = `MeetingAttendance/leave?meetingOccurrenceId=${id}&employeeId=31`;
    assert.equal((await request(leave, {})).status, 200);
    const before = (await request('MeetingAttendance/occurrence/' + id)).body.data;
    assert.equal((await request(leave, {})).status, 409); assert.equal((await request('MeetingAttendance/mark', body)).status, 409);
    assert.deepEqual((await request('MeetingAttendance/occurrence/' + id)).body.data, before);
  });

  test('manual attendance corrections validate clocks and selections while preserving employee identity', async () => {
    const { id } = await fixture('Active');
    const body = { meetingOccurrenceId: id, employeeId: 31, attendanceStatusId: 111,
      joinTime: new Date(Date.now() - 120000).toISOString(), leaveTime: new Date(Date.now() - 60000).toISOString(),
      durationMinutes: 999, approvedBy: 33, remarks: 'Manual entry' };
    const created = await request('MeetingAttendance', body); assert.equal(created.status, 200, JSON.stringify(created.body));
    const value = created.body.data; const path = 'MeetingAttendance/' + value.meetingAttendanceId;
    assert.equal(value.durationMinutes, 1); assert.equal(value.approvedBy, 31);
    assert.equal(Date.parse(value.joinTime + 'Z'), Date.parse(body.joinTime));
    assert.ok(Math.abs(Date.now() - Date.parse(value.createdOn + 'Z')) < 15000);
    assert.equal((await request('MeetingAttendance', body)).status, 409);
    for (const changes of [{ employeeId: 33 }, { meetingOccurrenceId: 99999 }])
      assert.equal((await request(path, { ...body, ...changes }, 'PUT')).status, 409);
    for (const changes of [{ attendanceStatusId: 113 }, { leaveTime: new Date(Date.now() - 180000).toISOString() },
      { joinTime: new Date(Date.now() + 3600000).toISOString(), leaveTime: null }])
      assert.equal((await request(path, { ...body, ...changes }, 'PUT')).status, 400);
    assert.deepEqual((await request(path)).body.data, value);
    assert.equal((await request(path, { ...body, remarks: 'Corrected entry' }, 'PUT')).status, 200);
    assert.equal((await request(path)).body.data.createdOn, value.createdOn);
    assert.equal((await request(path, undefined, 'DELETE')).status, 409);
    const unjoined = await request('MeetingAttendance', { meetingOccurrenceId: id, employeeId: 33, attendanceStatusId: 112 });
    assert.equal(unjoined.status, 200);
    assert.equal((await request('MeetingAttendance/' + unjoined.body.data.meetingAttendanceId, undefined, 'DELETE')).status, 200);
    assert.equal((await request('MeetingAttendance', { ...body, employeeId: 32 })).status, 400);
  });

  test('an audit insertion failure rolls back status, timestamps and attendance together', async () => {
    const { id } = await fixture('Active'); await request('MeetingAttendance/mark', { meetingOccurrenceId: id, employeeId: 31, attendanceStatusId: 111 });
    const before = await get(id);
    sql('ALTER TABLE "MeetingAuditLog" ADD CONSTRAINT "LifecycleTestFailure" CHECK ("ActionType" <> \'Ended\') NOT VALID');
    try {
      const result = await action('End', id); assert.equal(result.status, 500);
      assert.ok(!JSON.stringify(result.body).includes('LifecycleTestFailure'));
      assert.deepEqual(await get(id), before);
      assert.equal(sql(`SELECT "LeaveTime" IS NULL FROM "MeetingAttendance" WHERE "MeetingOccurrenceId" = ${id}`), 't');
      assert.equal((await history(id)).length, 0);
    } finally { sql('ALTER TABLE "MeetingAuditLog" DROP CONSTRAINT "LifecycleTestFailure"'); }
  });
}
