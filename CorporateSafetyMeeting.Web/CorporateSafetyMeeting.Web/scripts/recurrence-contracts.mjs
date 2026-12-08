import assert from 'node:assert/strict';
import { test } from 'node:test';

export function registerRecurrenceTests({ sql, request, invalid, createSeries, createSchedule, seriesBody }) {
  const recurrenceBody = (id, overrides = {}) => ({
    meetingSeriesId: id, recurrenceFrequencyId: 71, repeatInterval: 1,
    recurrenceEndType: 'Occurrences', totalOccurrences: 3, ...overrides
  });
  async function fixture(schedule = {}, recurrence = {}, series = {}) {
    const parent = await createSeries({ isRecurring: 'Y', ...series });
    const plan = await createSchedule({ meetingSeriesId: parent.meetingSeriesId, ...schedule });
    const body = recurrenceBody(parent.meetingSeriesId, recurrence);
    const result = await request('MeetingRecurrence', body);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return { id: parent.meetingSeriesId, schedule: plan, recurrence: result.body.data, body };
  }
  const generate = (id, scheduleId, employeeId = 31) => request(
    `MeetingOccurrence/generate/${id}?createdBy=${employeeId}${scheduleId == null ? '' : `&meetingScheduleId=${scheduleId}`}`,
    undefined, 'POST');
  async function rows(id) {
    const result = await request('MeetingOccurrence');
    assert.equal(result.status, 200);
    return result.body.data.filter(item => item.meetingSeriesId === id)
      .sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate));
  }
  async function generated(id, count, scheduleId) {
    const result = await generate(id, scheduleId);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.success, true);
    assert.equal(result.body.data, count);
    assert.ok(result.body.timestamp);
  }
  const occurrenceBody = (id, overrides = {}) => ({
    meetingSeriesId: id, meetingCode: `MANUAL-${id}`, occurrenceDate: '2026-11-03',
    scheduledStartDateTime: '2026-11-03T09:00:00', scheduledEndDateTime: '2026-11-03T10:00:00',
    meetingStatusId: 82, createdBy: 31, ...overrides
  });

  for (const [name, changes, message] of [
    ['zero interval', { repeatInterval: 0 }, /RepeatInterval/],
    ['negative interval', { repeatInterval: -1 }, /RepeatInterval/],
    ['excessive interval', { repeatInterval: 1001 }, /RepeatInterval/],
    ['missing count', { totalOccurrences: null }, /count is required/],
    ['zero count', { totalOccurrences: 0 }, /TotalOccurrences/],
    ['excessive count', { totalOccurrences: 1001 }, /TotalOccurrences/],
    ['unknown end type', { recurrenceEndType: 'Forever' }, /RecurrenceEndType/],
    ['missing end date', { recurrenceEndType: 'Date', totalOccurrences: null }, /end date is required/],
    ['conflicting end fields', { endDate: '2026-12-31' }, /only allowed/],
    ['count on Never', { recurrenceEndType: 'Never' }, /only allowed/],
    ['empty weekly days', { recurrenceFrequencyId: 72 }, /weekday names/],
    ['numeric weekly days', { recurrenceFrequencyId: 72, daysOfWeek: '1,3' }, /weekday names/],
    ['invalid weekly days', { recurrenceFrequencyId: 72, daysOfWeek: 'Monday,Funday' }, /weekday names/],
    ['empty weekday token', { recurrenceFrequencyId: 72, daysOfWeek: 'Monday,' }, /weekday names/],
    ['weekday on daily', { daysOfWeek: 'Monday' }, /only allowed/],
    ['day on daily', { dayOfMonth: 10 }, /only allowed/],
    ['invalid month day', { recurrenceFrequencyId: 73, dayOfMonth: 32 }, /DayOfMonth/],
    ['invalid yearly month', { recurrenceFrequencyId: 75, monthOfYear: 13 }, /MonthOfYear/],
    ['month on monthly', { recurrenceFrequencyId: 73, monthOfYear: 2 }, /only allowed/],
    ['missing frequency', { recurrenceFrequencyId: 9999 }, /active recurrence frequency/],
    ['deleted frequency', { recurrenceFrequencyId: 76 }, /active recurrence frequency/],
    ['unsupported frequency', { recurrenceFrequencyId: 77 }, /not supported/]
  ]) {
    test(`recurrence rejects ${name} without persisting`, async () => {
      const series = await createSeries({ isRecurring: 'Y' });
      invalid(await request('MeetingRecurrence', recurrenceBody(series.meetingSeriesId, changes)), message);
      assert.equal(sql(`SELECT count(*) FROM "MeetingRecurrence" WHERE "MeetingSeriesId" = ${series.meetingSeriesId};`), '0');
    });
  }

  test('recurrence validates series activity and meeting-type eligibility', async () => {
    invalid(await request('MeetingRecurrence', recurrenceBody(99999)), /active recurring/);
    invalid(await request('MeetingRecurrence', recurrenceBody(51)), /active recurring/);
    const inactive = await createSeries({ isRecurring: 'Y', isActive: 'N' });
    invalid(await request('MeetingRecurrence', recurrenceBody(inactive.meetingSeriesId)), /active recurring/);
    const legacy = await createSeries({ isRecurring: 'Y' });
    sql(`UPDATE "MeetingSeries" SET "MeetingTypeId" = 22 WHERE "MeetingSeriesId" = ${legacy.meetingSeriesId};`);
    invalid(await request('MeetingRecurrence', recurrenceBody(legacy.meetingSeriesId)), /does not allow/);
  });

  for (const [name, schedule, recurrence, expected] of [
    ['daily interval', {}, { repeatInterval: 2 }, ['2026-11-02', '2026-11-04', '2026-11-06']],
    ['inclusive date end', {}, { recurrenceEndType: 'Date', totalOccurrences: null, endDate: '2026-11-04' }, ['2026-11-02', '2026-11-03', '2026-11-04']],
    ['weekly anchored on Monday', { startDate: '2026-11-04' }, { recurrenceFrequencyId: 72, repeatInterval: 2, daysOfWeek: ' friday, monday,FRIDAY ', totalOccurrences: 4 }, ['2026-11-06', '2026-11-16', '2026-11-20', '2026-11-30']],
    ['weekly skips days before start', { startDate: '2026-11-04' }, { recurrenceFrequencyId: 72, daysOfWeek: 'Monday,Wednesday', totalOccurrences: 3 }, ['2026-11-04', '2026-11-09', '2026-11-11']],
    ['monthly month-end without drift', { startDate: '2027-01-31' }, { recurrenceFrequencyId: 73 }, ['2027-01-31', '2027-02-28', '2027-03-31']],
    ['monthly does not backdate', { startDate: '2026-11-20' }, { recurrenceFrequencyId: 73, dayOfMonth: 10 }, ['2026-12-10', '2027-01-10', '2027-02-10']],
    ['monthly checks the actual date against end', { startDate: '2026-11-20' }, { recurrenceFrequencyId: 73, dayOfMonth: 10, recurrenceEndType: 'Date', totalOccurrences: null, endDate: '2026-12-15' }, ['2026-12-10']],
    ['quarterly month-end', { startDate: '2026-01-31' }, { recurrenceFrequencyId: 74, totalOccurrences: 4 }, ['2026-01-31', '2026-04-30', '2026-07-31', '2026-10-31']],
    ['quarterly interval', { startDate: '2026-01-31' }, { recurrenceFrequencyId: 74, repeatInterval: 2 }, ['2026-01-31', '2026-07-31', '2027-01-31']],
    ['yearly skips dates before start', { startDate: '2026-08-01' }, { recurrenceFrequencyId: 75, monthOfYear: 6, dayOfMonth: 10 }, ['2027-06-10', '2028-06-10', '2029-06-10']],
    ['leap-day yearly without drift', { startDate: '2028-02-29' }, { recurrenceFrequencyId: 75, totalOccurrences: 5 }, ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']],
    ['date range with no eligible date', { startDate: '2026-11-20' }, { recurrenceFrequencyId: 73, dayOfMonth: 10, recurrenceEndType: 'Date', totalOccurrences: null, endDate: '2026-11-30' }, []]
  ]) {
    test(`${name} generates intended dates and repetition adds nothing`, async () => {
      const item = await fixture(schedule, recurrence);
      await generated(item.id, expected.length);
      const first = await rows(item.id);
      assert.deepEqual(first.map(value => value.occurrenceDate), expected);
      assert.ok(first.every(value => value.meetingStatusId === 82));
      if (recurrence.daysOfWeek?.includes('friday')) assert.equal(item.recurrence.daysOfWeek, 'Monday,Friday');
      await generated(item.id, 0);
      assert.deepEqual(await rows(item.id), first);
    });
  }

  test('Never is a rolling one-year window from today, not an extension on every call', async () => {
    // The schedule started in the past; a never-ending series covers today (in the schedule zone) to one year ahead.
    const item = await fixture({ startDate: '2026-11-02' }, { recurrenceEndType: 'Never', totalOccurrences: null });
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); // Asia/Kolkata (UTC+05:30)
    const next = new Date(today + 'T00:00:00Z'); next.setUTCFullYear(next.getUTCFullYear() + 1);
    const days = Math.round((next - new Date(today + 'T00:00:00Z')) / 86400000) + 1;
    await generated(item.id, days);
    const first = await rows(item.id);
    assert.equal(first[0].occurrenceDate, today);
    assert.equal(first.at(-1).occurrenceDate, next.toISOString().slice(0, 10));
    await generated(item.id, 0);
    assert.equal((await rows(item.id)).length, days);
  });

  test('existing cancelled occurrences occupy intended slots without extending the count', async () => {
    const item = await fixture();
    const existing = await request('MeetingOccurrence', occurrenceBody(item.id));
    assert.equal(existing.status, 200, JSON.stringify(existing.body));
    assert.equal((await request('MeetingOccurrence/CancelMeeting', {
      meetingOccurrenceId: existing.body.data.meetingOccurrenceId, cancellationReason: 'Cancelled fixture'
    })).status, 200);
    await generated(item.id, 2);
    const first = await rows(item.id);
    assert.deepEqual(first.map(value => value.occurrenceDate), ['2026-11-02', '2026-11-03', '2026-11-04']);
    assert.equal(first[1].meetingStatusId, 85);
    await generated(item.id, 0);
    assert.deepEqual(await rows(item.id), first);
  });

  test('non-recurring series generates one date without a recurrence configuration', async () => {
    const series = await createSeries({ isRecurring: 'N' });
    await createSchedule({ meetingSeriesId: series.meetingSeriesId });
    await generated(series.meetingSeriesId, 1);
    await generated(series.meetingSeriesId, 0);
  });

  test('generation uses active schedules and requires a choice when multiple are active', async () => {
    const item = await fixture();
    const second = await createSchedule({ meetingSeriesId: item.id, startDate: '2026-11-20', startTime: '15:00:00', endTime: '16:00:00' });
    const ambiguous = await generate(item.id);
    assert.equal(ambiguous.status, 409);
    assert.match(ambiguous.body.message, /meetingScheduleId/);
    assert.equal((await rows(item.id)).length, 0);
    const unrelated = await createSchedule({ meetingSeriesId: 51 });
    invalid(await generate(item.id, unrelated.meetingScheduleId), /belonging to this series/);
    await generated(item.id, 3, second.meetingScheduleId);
    assert.equal((await rows(item.id))[0].scheduledStartDateTime, '2026-11-20T15:00:00');
    await request(`MeetingSchedule/${item.schedule.meetingScheduleId}`, undefined, 'DELETE');
    invalid(await generate(item.id, item.schedule.meetingScheduleId), /active schedule/);
    await generated(item.id, 0);
  });

  test('generation rejects missing/inactive series, missing schedules/configuration', async () => {
    invalid(await generate(999999), /active meeting series/);
    invalid(await generate(54), /active meeting series/);
    const series = await createSeries({ isRecurring: 'Y' });
    invalid(await generate(series.meetingSeriesId), /active schedule/);
    await createSchedule({ meetingSeriesId: series.meetingSeriesId });
    invalid(await generate(series.meetingSeriesId), /Configure recurrence/);
  });

  test('duplicate configurations and conflicting updates are rejected without data loss', async () => {
    const first = await fixture();
    const second = await fixture();
    assert.equal((await request('MeetingRecurrence', first.body)).status, 409);
    invalid(await request(`MeetingRecurrence/${first.recurrence.meetingRecurrenceId}`, { ...first.body, repeatInterval: 0 }, 'PUT'));
    assert.equal((await request(`MeetingRecurrence/${first.recurrence.meetingRecurrenceId}`, { ...first.body, meetingSeriesId: second.id }, 'PUT')).status, 409);
    assert.deepEqual((await request(`MeetingRecurrence/${first.recurrence.meetingRecurrenceId}`)).body.data, first.recurrence);
    const updated = await request(`MeetingRecurrence/${first.recurrence.meetingRecurrenceId}`, { ...first.body, repeatInterval: 2 }, 'PUT');
    assert.equal(updated.status, 200);
    await generated(first.id, 3);
    assert.deepEqual((await rows(first.id)).map(row => row.occurrenceDate), ['2026-11-02', '2026-11-04', '2026-11-06']);
    assert.equal((await request(`MeetingRecurrence/${first.recurrence.meetingRecurrenceId}`, undefined, 'DELETE')).status, 200);
    assert.equal((await request(`MeetingRecurrence/${first.recurrence.meetingRecurrenceId}`)).status, 404);
    invalid(await generate(first.id), /Configure recurrence/);
    assert.equal((await rows(first.id)).length, 3);
  });

  test('legacy duplicate and invalid recurrence rows are rejected before any insertion', async () => {
    const item = await fixture();
    sql(`INSERT INTO "MeetingRecurrence" ("MeetingSeriesId", "RecurrenceFrequencyId", "RepeatInterval", "RecurrenceEndType", "TotalOccurrences") VALUES (${item.id}, 71, 1, 'Occurrences', 3);`);
    assert.equal((await generate(item.id)).status, 409);
    assert.equal((await rows(item.id)).length, 0);
    sql(`DELETE FROM "MeetingRecurrence" WHERE "MeetingSeriesId" = ${item.id} AND "MeetingRecurrenceId" <> ${item.recurrence.meetingRecurrenceId};`);
    sql(`UPDATE "MeetingRecurrence" SET "RepeatInterval" = 0 WHERE "MeetingSeriesId" = ${item.id};`);
    invalid(await generate(item.id), /RepeatInterval/);
    sql(`UPDATE "MeetingRecurrence" SET "RepeatInterval" = 1, "RecurrenceFrequencyId" = 76 WHERE "MeetingSeriesId" = ${item.id};`);
    invalid(await generate(item.id), /active recurrence frequency/);
    sql(`UPDATE "MeetingRecurrence" SET "RecurrenceFrequencyId" = 77 WHERE "MeetingSeriesId" = ${item.id};`);
    invalid(await generate(item.id), /not supported/);
    assert.equal((await rows(item.id)).length, 0);
  });

  test('concurrent recurrence creation permits exactly one configuration per series', async () => {
    const series = await createSeries({ isRecurring: 'Y' });
    const results = await Promise.all([request('MeetingRecurrence', recurrenceBody(series.meetingSeriesId)), request('MeetingRecurrence', recurrenceBody(series.meetingSeriesId))]);
    assert.deepEqual(results.map(value => value.status).sort(), [200, 409]);
    assert.equal(sql(`SELECT count(*) FROM "MeetingRecurrence" WHERE "MeetingSeriesId" = ${series.meetingSeriesId};`), '1');
  });

  test('concurrent generation is idempotent and code allocation works across series', async () => {
    const first = await fixture({}, { totalOccurrences: 5 }, { meetingCodePrefix: 'SHARED' });
    const results = await Promise.all(Array.from({ length: 4 }, () => generate(first.id)));
    assert.ok(results.every(result => result.status === 200), JSON.stringify(results));
    assert.deepEqual(results.map(result => result.body.data).sort(), [0, 0, 0, 5]);
    const second = await fixture({}, { totalOccurrences: 5 }, { meetingCodePrefix: 'SHARED' });
    const third = await fixture({}, { totalOccurrences: 5 }, { meetingCodePrefix: 'SHARED' });
    const parallel = await Promise.all([generate(second.id), generate(third.id)]);
    assert.ok(parallel.every(result => result.status === 200 && result.body.data === 5), JSON.stringify(parallel));
    const all = [...await rows(first.id), ...await rows(second.id), ...await rows(third.id)];
    assert.equal(new Set(all.map(row => row.meetingCode)).size, 15);
    for (const row of all) assert.equal(row.meetingCode, `SHARED-${String(row.meetingOccurrenceId).padStart(6, '0')}`);
  });

  test('invalid end date and oversized/unrepresentable calendars fail safely', async () => {
    const series = await createSeries({ isRecurring: 'Y' });
    await createSchedule({ meetingSeriesId: series.meetingSeriesId });
    invalid(await request('MeetingRecurrence', recurrenceBody(series.meetingSeriesId, { recurrenceEndType: 'Date', totalOccurrences: null, endDate: '2026-11-01' })), /before the schedule start/);
    invalid(await request('MeetingRecurrence', recurrenceBody(series.meetingSeriesId, { recurrenceEndType: 'Date', totalOccurrences: null, endDate: '2030-11-01' })), /limited to 1000/);
    const distant = await createSeries({ isRecurring: 'Y' });
    await createSchedule({ meetingSeriesId: distant.meetingSeriesId, startDate: '9999-12-31' });
    invalid(await request('MeetingRecurrence', recurrenceBody(distant.meetingSeriesId, { totalOccurrences: 2 })), /calendar range/);
    assert.equal((await rows(series.meetingSeriesId)).length, 0);
    assert.equal((await rows(distant.meetingSeriesId)).length, 0);
  });

  test('local clocks survive a different database timezone and daylight-saving changes', async () => {
    assert.equal(sql('SHOW timezone;'), 'America/New_York');
    const india = await fixture({ startTime: '10:00:00', endTime: '11:00:00', timeZone: 'Asia/Kolkata' });
    await generated(india.id, 3);
    assert.equal((await rows(india.id))[0].scheduledStartDateTime, '2026-11-02T10:00:00');
    assert.equal(sql(`SELECT "ScheduledStartDateTime"::time FROM "MeetingOccurrence" WHERE "MeetingSeriesId" = ${india.id} ORDER BY "OccurrenceDate" LIMIT 1;`), '10:00:00');
    const daylight = await fixture({ startDate: '2027-03-13', startTime: '10:00:00', endTime: '11:00:00', timeZone: 'America/New_York' });
    await generated(daylight.id, 3);
    assert.ok((await rows(daylight.id)).every(row => row.scheduledStartDateTime.endsWith('T10:00:00')));
  });

  for (const [name, startDate, startTime, endTime] of [
    ['spring gap', '2027-03-13', '02:30:00', '03:30:00'],
    ['autumn ambiguity', '2027-11-06', '01:30:00', '02:30:00']
  ]) {
    test(`daylight-saving ${name} rejects the whole batch before writing`, async () => {
      const item = await fixture({ startDate, startTime, endTime, timeZone: 'America/New_York' });
      invalid(await generate(item.id), /daylight saving/);
      assert.equal((await rows(item.id)).length, 0);
    });
  }

  test('legacy invalid schedule times and timezones do not reach generation', async () => {
    const item = await fixture();
    sql(`UPDATE "MeetingSchedule" SET "TimeZone" = 'Invalid/Zone' WHERE "MeetingScheduleId" = ${item.schedule.meetingScheduleId};`);
    invalid(await generate(item.id), /IANA time zone/);
    sql(`UPDATE "MeetingSchedule" SET "TimeZone" = 'UTC', "EndTime" = "StartTime" WHERE "MeetingScheduleId" = ${item.schedule.meetingScheduleId};`);
    invalid(await generate(item.id), /later than start/);
    assert.equal((await rows(item.id)).length, 0);
  });

  test('missing active Scheduled master rejects generation instead of using an ID constant', async () => {
    const item = await fixture();
    sql('UPDATE "MeetingStatusMaster" SET "IsDeleted" = \'Y\' WHERE "MeetingStatusId" = 82;');
    try { invalid(await generate(item.id), /active Scheduled/); }
    finally { sql('UPDATE "MeetingStatusMaster" SET "IsDeleted" = \'N\' WHERE "MeetingStatusId" = 82;'); }
    assert.equal((await rows(item.id)).length, 0);
  });

  test('manual occurrence create/edit/reschedule preserves local clocks and rejects UTC input', async () => {
    const series = await createSeries();
    invalid(await request('MeetingOccurrence', occurrenceBody(series.meetingSeriesId, { scheduledStartDateTime: '2026-11-03T09:00:00Z' })), /without Z/);
    const body = occurrenceBody(series.meetingSeriesId);
    const created = await request('MeetingOccurrence', body);
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const id = created.body.data.meetingOccurrenceId;
    assert.equal(created.body.data.scheduledStartDateTime, body.scheduledStartDateTime);
    assert.equal((await request(`MeetingOccurrence/${id}`, { ...body, scheduledStartDateTime: '2026-11-03T09:30:00' }, 'PUT')).status, 200);
    assert.equal((await request(`MeetingOccurrence/${id}`)).body.data.scheduledStartDateTime, '2026-11-03T09:30:00');
    const rescheduled = await request('MeetingOccurrence/RescheduleMeeting', {
      meetingOccurrenceId: id, scheduledStartDateTime: '2026-11-05T10:00:00', scheduledEndDateTime: '2026-11-05T11:00:00'
    });
    assert.equal(rescheduled.status, 200, JSON.stringify(rescheduled.body));
    const current = (await request(`MeetingOccurrence/${id}`)).body.data;
    assert.equal(current.scheduledStartDateTime, '2026-11-05T10:00:00');
    assert.equal(current.occurrenceDate, '2026-11-05');
    assert.equal(current.meetingStatusId, 82);
  });

  test('a legacy meeting-code collision rolls back the entire generated batch', async () => {
    const item = await fixture({}, {}, { meetingCodePrefix: 'CLASH' });
    const next = Number(sql('SELECT last_value FROM "MeetingOccurrence_MeetingOccurrenceId_seq";')) + 2;
    const manual = await request('MeetingOccurrence', occurrenceBody(51, { meetingCode: `CLASH-${String(next).padStart(6, '0')}` }));
    assert.equal(manual.status, 200, JSON.stringify(manual.body));
    assert.equal((await generate(item.id)).status, 409);
    assert.equal((await rows(item.id)).length, 0);
    await generated(item.id, 3); // Sequence values consumed by a rolled-back transaction are not reused.
    assert.ok((await rows(item.id)).every(row => row.meetingCode.startsWith('CLASH-')));
  });

  test('generated codes fit the existing 30-character column with large identity values', async () => {
    const prefix = 'ABCDEFGHIJKLMNOPQRST';
    const item = await fixture({}, { totalOccurrences: 1 }, { meetingCodePrefix: prefix });
    sql('SELECT setval(\'"MeetingOccurrence_MeetingOccurrenceId_seq"\', 10000000000);');
    await generated(item.id, 1);
    const row = (await rows(item.id))[0];
    assert.equal(row.meetingCode.length, 30);
    assert.ok(row.meetingCode.endsWith(`-${row.meetingOccurrenceId}`));
    assert.ok(prefix.startsWith(row.meetingCode.split('-')[0]));
  });
}
