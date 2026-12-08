import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';

// Meetings follow the clock: stored time zones, the start window, overdue meetings, automatic end of
// forgotten meetings, rolling never-ending recurrence, no past dates, and schedule edits moving meetings.
// Restarts the disposable API with production clock settings (CSM_REAL_CLOCK=1), then restores the default.
export function registerClockTests({ request, sql, createSeries, createSchedule, restartApi }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const clock = ms => new Date(ms).toISOString().slice(0, 19);           // UTC wall clock, no Z
  const date = ms => clock(ms).slice(0, 10), time = ms => clock(ms).slice(11, 19);
  const minutes = n => Date.now() + n * 60000;
  const code = () => 'CLK-' + randomBytes(5).toString('hex');
  const occurrence = async (startMs, endMs, extra = {}) => {
    const series = await createSeries({ title: 'Clock rules ' + code() });
    return ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: code(), occurrenceDate: date(startMs),
      scheduledStartDateTime: clock(startMs), scheduledEndDateTime: clock(endMs), meetingStatusId: 82, timeZone: 'UTC', ...extra }));
  };
  const get = async id => ok(await request('MeetingOccurrence/' + id));
  const generate = id => request(`MeetingOccurrence/generate/${id}`, undefined, 'POST');
  const datesOf = id => sql(`SELECT string_agg("OccurrenceDate"::text, ',' ORDER BY "OccurrenceDate") FROM "MeetingOccurrence" WHERE "MeetingSeriesId"=${id}`).split(',').filter(Boolean);
  const today = () => date(Date.now());
  let rolling; // never-ending series reused by the extender test

  test('clock: restart the API with production clock rules', { timeout: 60000 }, async () => {
    process.env.CSM_REAL_CLOCK = '1'; await restartApi();
    assert.equal((await request('auth/session')).body.data.user?.username != null, true);
  });

  test('clock: meetings store a time zone from the request, else the series schedule, and reject invalid zones', async () => {
    const series = await createSeries({ title: 'Zone source ' + code() });
    await createSchedule({ meetingSeriesId: series.meetingSeriesId, timeZone: 'Europe/London' });
    const start = minutes(60 * 24 * 30);
    const fromSchedule = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: code(), occurrenceDate: date(start),
      scheduledStartDateTime: clock(start), scheduledEndDateTime: clock(start + 3600000), meetingStatusId: 82 }));
    assert.equal(fromSchedule.timeZone, 'Europe/London');
    assert.equal((await occurrence(start, start + 3600000)).timeZone, 'UTC');
    const bad = await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: code(), occurrenceDate: date(start + 86400000),
      scheduledStartDateTime: clock(start + 86400000), scheduledEndDateTime: clock(start + 90000000), meetingStatusId: 82, timeZone: 'Mars/Base' });
    assert.equal(bad.status, 400);
  });

  test('clock: a meeting can only be started from 30 minutes before its start', async () => {
    const m = await occurrence(minutes(180), minutes(240));
    let current = await get(m.meetingOccurrenceId);
    assert.deepEqual(current.allowedActions, ['reschedule', 'cancel']); assert.equal(current.isOverdue, false);
    assert.ok(Math.abs(Date.parse(current.startAvailableFromUtc) - minutes(150)) < 120000, current.startAvailableFromUtc);
    const early = await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: m.meetingOccurrenceId });
    assert.equal(early.status, 409); assert.match(early.body.message, /can be started from .*\(UTC\)/);
    ok(await request('MeetingOccurrence/RescheduleMeeting', { meetingOccurrenceId: m.meetingOccurrenceId, scheduledStartDateTime: clock(minutes(10)), scheduledEndDateTime: clock(minutes(70)) }));
    current = await get(m.meetingOccurrenceId);
    assert.ok(current.allowedActions.includes('start'));
    ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: m.meetingOccurrenceId }));
    ok(await request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: m.meetingOccurrenceId }));
  });

  test('clock: a meeting never started is overdue and must be rescheduled or cancelled', async () => {
    const m = await occurrence(minutes(-360), minutes(-300));
    const current = await get(m.meetingOccurrenceId);
    assert.equal(current.isOverdue, true); assert.deepEqual(current.allowedActions, ['reschedule', 'cancel']);
    const late = await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: m.meetingOccurrenceId });
    assert.equal(late.status, 409); assert.match(late.body.message, /has passed without it being started/);
    // Still startable shortly after the scheduled end (2-hour grace), and not overdue.
    const grace = await occurrence(minutes(-90), minutes(-30));
    const g = await get(grace.meetingOccurrenceId);
    assert.equal(g.isOverdue, false); assert.ok(g.allowedActions.includes('start'));
  });

  test('clock: a meeting left in progress 4 hours after its scheduled end is ended automatically', { timeout: 60000 }, async () => {
    const m = await occurrence(minutes(-20), minutes(40));
    ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: m.meetingOccurrenceId }));
    sql(`UPDATE "MeetingOccurrence" SET "ScheduledStartDateTime"='${clock(minutes(-360))}',"ScheduledEndDateTime"='${clock(minutes(-300))}' WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);
    let status = 'Active';
    for (let i = 0; i < 100 && status === 'Active'; i++) { await new Promise(r => setTimeout(r, 250)); status = (await get(m.meetingOccurrenceId)).statusName; }
    assert.equal(status, 'Completed');
    assert.match(sql(`SELECT "Remarks" FROM "MeetingAuditLog" WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId} AND "ActionType"='Ended'`), /^Ended automatically: still in progress 4 hours after the scheduled end, with nobody in the room\. Closed 0 open attendance records\.$/);
    // A meeting only 3 hours past its end is left alone.
    const recent = await occurrence(minutes(-20), minutes(40));
    ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: recent.meetingOccurrenceId }));
    sql(`UPDATE "MeetingOccurrence" SET "ScheduledStartDateTime"='${clock(minutes(-240))}',"ScheduledEndDateTime"='${clock(minutes(-180))}' WHERE "MeetingOccurrenceId"=${recent.meetingOccurrenceId}`);
    await new Promise(r => setTimeout(r, 3000));
    assert.equal((await get(recent.meetingOccurrenceId)).statusName, 'Active');
    ok(await request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: recent.meetingOccurrenceId }));
  });

  test('clock: never-ending series cover a rolling year from today, and generation skips past dates', async () => {
    const series = await createSeries({ title: 'Rolling weekly ' + code(), isRecurring: 'Y' });
    const startDate = date(Date.now() - 400 * 86400000);
    await createSchedule({ meetingSeriesId: series.meetingSeriesId, startDate, startTime: '23:00:00', endTime: '23:30:00', timeZone: 'UTC' });
    ok(await request('MeetingRecurrence', { meetingSeriesId: series.meetingSeriesId, recurrenceFrequencyId: 72, repeatInterval: 1, daysOfWeek: 'Monday,Thursday', recurrenceEndType: 'Never' }));
    const added = ok(await generate(series.meetingSeriesId));
    const dates = datesOf(series.meetingSeriesId);
    assert.equal(dates.length, added);
    assert.ok(dates.every(d => d >= today()), 'no past meetings: ' + dates[0]);
    assert.ok(added >= 100 && added <= 106, 'about two meetings a week for a year: ' + added);
    assert.ok(dates.at(-1) > date(Date.now() + 358 * 86400000), 'reaches a year ahead: ' + dates.at(-1));
    assert.ok(dates.at(-1) <= date(Date.now() + 366 * 86400000));
    assert.equal(ok(await generate(series.meetingSeriesId)), 0, 'running Generate again adds nothing');
    assert.equal(sql(`SELECT count(DISTINCT "TimeZone") || ':' || min("TimeZone") FROM "MeetingOccurrence" WHERE "MeetingSeriesId"=${series.meetingSeriesId}`), '1:UTC');
    // A fixed date range that started in the past only produces the remaining dates.
    const daily = await createSeries({ title: 'Past range ' + code(), isRecurring: 'Y' });
    await createSchedule({ meetingSeriesId: daily.meetingSeriesId, startDate: date(Date.now() - 10 * 86400000), startTime: '23:00:00', endTime: '23:30:00', timeZone: 'UTC' });
    ok(await request('MeetingRecurrence', { meetingSeriesId: daily.meetingSeriesId, recurrenceFrequencyId: 71, repeatInterval: 1, recurrenceEndType: 'Date', endDate: date(Date.now() + 2 * 86400000) }));
    ok(await generate(daily.meetingSeriesId));
    const remaining = datesOf(daily.meetingSeriesId);
    assert.ok(remaining.length >= 2 && remaining.length <= 3 && remaining.every(d => d >= today()), remaining.join(','));
    rolling = series.meetingSeriesId;
  });

  test('clock: the daily extender tops up never-ending series after a restart', { timeout: 60000 }, async () => {
    const id = rolling;
    const before = datesOf(id).length;
    const cutoff = date(Date.now() + 60 * 86400000);
    sql(`DELETE FROM "MeetingOccurrence" WHERE "MeetingSeriesId"=${id} AND "OccurrenceDate" > '${cutoff}'`);
    assert.ok(datesOf(id).length < before - 30);
    await restartApi();
    let count = 0;
    for (let i = 0; i < 80 && count < before; i++) { await new Promise(r => setTimeout(r, 250)); count = datesOf(id).length; }
    assert.equal(count, before);
  });

  test('clock: changing a schedule moves upcoming meetings that still follow it, with notices and audit', async () => {
    const series = await createSeries({ title: 'Schedule move ' + code(), isRecurring: 'Y' });
    const first = date(Date.now() + 2 * 86400000);
    const schedule = await createSchedule({ meetingSeriesId: series.meetingSeriesId, startDate: first, startTime: '09:00:00', endTime: '10:00:00', timeZone: 'UTC', physicalLocation: null });
    ok(await request('MeetingRecurrence', { meetingSeriesId: series.meetingSeriesId, recurrenceFrequencyId: 71, repeatInterval: 1, recurrenceEndType: 'Occurrences', totalOccurrences: 4 }));
    assert.equal(ok(await generate(series.meetingSeriesId)), 4);
    const ids = sql(`SELECT string_agg("MeetingOccurrenceId"::text, ',' ORDER BY "OccurrenceDate") FROM "MeetingOccurrence" WHERE "MeetingSeriesId"=${series.meetingSeriesId}`).split(',').map(Number);
    // One meeting was moved by hand and one was cancelled: both keep their own state.
    const moved = await get(ids[1]);
    ok(await request('MeetingOccurrence/RescheduleMeeting', { meetingOccurrenceId: ids[1], scheduledStartDateTime: moved.occurrenceDate + 'T14:00:00', scheduledEndDateTime: moved.occurrenceDate + 'T15:00:00' }));
    ok(await request('MeetingOccurrence/CancelMeeting', { meetingOccurrenceId: ids[2], cancellationReason: 'Plant shutdown' }));
    const result = await request('MeetingSchedule/' + schedule.meetingScheduleId, { meetingSeriesId: series.meetingSeriesId, startDate: first,
      startTime: '11:00:00', endTime: '12:30:00', timeZone: 'UTC', physicalLocation: null, onlineMeetingEnabled: 'Y' }, 'PUT');
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.data.movedMeetings, 2);
    assert.match(result.body.message, /2 upcoming meetings moved/);
    const times = id => sql(`SELECT to_char("ScheduledStartDateTime",'HH24:MI')||'-'||to_char("ScheduledEndDateTime",'HH24:MI') FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId"=${id}`);
    assert.deepEqual(ids.map(times), ['11:00-12:30', '14:00-15:00', '09:00-10:00', '11:00-12:30']);
    assert.equal(sql(`SELECT count(*) FROM "MeetingAuditLog" WHERE "MeetingOccurrenceId" IN (${ids[0]},${ids[3]}) AND "Remarks"='Moved with its schedule.'`), '2');
    // Editing the schedule without changing time/location/zone moves nothing.
    const again = await request('MeetingSchedule/' + schedule.meetingScheduleId, { meetingSeriesId: series.meetingSeriesId, startDate: first,
      startTime: '11:00:00', endTime: '12:30:00', timeZone: 'UTC', physicalLocation: null, onlineMeetingEnabled: 'Y' }, 'PUT');
    assert.equal(again.body.data.movedMeetings, 0);
  });

  test('clock: overdue action items notify their assignee once per due date', { timeout: 30000 }, async () => {
    sql(`INSERT INTO "ActionItemStatusMaster" ("ActionItemStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (201,'Open','N'),(203,'Completed','N') ON CONFLICT DO NOTHING;
      INSERT INTO "PriorityMaster" ("PriorityId","PriorityName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (211,'Medium','N') ON CONFLICT DO NOTHING;
      INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (7701,'Overdue owner','CLK7701','clk7701@example.invalid','N') ON CONFLICT DO NOTHING;`);
    const meeting = await occurrence(minutes(-120), minutes(-60), { timeZone: 'Asia/Kolkata' });
    const local = days => new Date(Date.now() + 330 * 60000 + days * 86400000).toISOString().slice(0, 10);
    const add = (target, status, closed) => sql(`INSERT INTO "MeetingActionItem" ("MeetingOccurrenceId","ActionDescription","AssignedToEmployeeId","TargetDate","PriorityId","ActionItemStatusId","ClosedOn","IsDeleted","CreatedBy","CreatedOn")
      VALUES (${meeting.meetingOccurrenceId},'Overdue check '||${status}||' '||'${target}',7701,'${target}',211,${status},${closed ? "timezone('UTC',now())" : 'NULL'},'N',31,timezone('UTC',now())) RETURNING "MeetingActionItemId";`).trim().split(String.fromCharCode(10))[0].trim();
    const late = add(local(-1), 201, false); add(local(1), 201, false); add(local(-3), 203, true); add(local(0), 201, false);
    const raised = () => sql(`SELECT string_agg("MeetingActionItemId"||'@'||split_part("MessageKey",':',3),',' ORDER BY "Id") FROM "WorkNotice" WHERE "EmployeeId"=7701 AND "Kind"='ActionOverdue'`);
    const until = async expected => { for (let i = 0; i < 100 && raised() !== expected; i++) await new Promise(r => setTimeout(r, 100)); assert.equal(raised(), expected); };
    await until(`${late}@${local(-1)}`);
    await new Promise(r => setTimeout(r, 2500));
    assert.equal(raised(), `${late}@${local(-1)}`, 'repeated worker passes do not duplicate the notice');
    assert.equal(sql(`SELECT count(*) FROM "MeetingEmailDelivery" e JOIN "WorkNotice" w ON w."Id"=e."WorkNoticeId" WHERE w."EmployeeId"=7701`), '1');
    sql(`UPDATE "MeetingActionItem" SET "TargetDate"='${local(-2)}' WHERE "MeetingActionItemId"=${late}`);
    await until(`${late}@${local(-1)},${late}@${local(-2)}`);
  });

  test('clock: restore the default test API settings', { timeout: 60000 }, async () => {
    delete process.env.CSM_REAL_CLOCK; await restartApi();
  });
}
