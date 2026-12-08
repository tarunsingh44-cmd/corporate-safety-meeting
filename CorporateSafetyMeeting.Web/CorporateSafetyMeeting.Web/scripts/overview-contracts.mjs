import assert from 'node:assert/strict';
import { test } from 'node:test';

// The Overview asks the server for one page at a time, with counts per view (today, next 7 days, upcoming, in progress,
// overdue, past, all), status/search/date filters and paging, instead of downloading every meeting ever created.
export function registerOverviewTests({ request, sql, authClient }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const kolkata = days => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + days * 86400000));
  const T = kolkata(0);
  const password = 'Synthetic-overview-password-2026!';
  let organizer, ids;
  const page = async (query = '', client = organizer) => ok(await client.request('MeetingOccurrence/overview?today=' + T + (query ? '&' + query : '')));
  const codes = data => data.items.map(m => m.meetingCode);

  test('overview: setup an organizer with meetings in the past, today, this week and later', async () => {
    sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
      (7971,'Overview organizer','OV7971','ov1@example.invalid','N'),(7972,'Overview bystander','OV7972','ov2@example.invalid','N') ON CONFLICT DO NOTHING;`);
    for (const [employeeId, username, role] of [[7971, 'overview-organizer', 'Organizer'], [7972, 'overview-bystander', 'Employee']])
      ok(await request('accounts', { employeeId, username, role, temporaryPassword: password }));
    sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId" IN (7971,7972)`);
    organizer = authClient(); ok(await organizer.request('auth/session')); ok(await organizer.request('auth/login', { username: 'overview-organizer', password }));
    const series = ok(await organizer.request('MeetingSeries', { meetingCodePrefix: 'OV', title: 'Overview huddle', meetingTypeId: 21, meetingModeId: 12, isRecurring: 'N', isActive: 'Y' }));
    const plan = [['OV-A', -5, 'Scheduled'], ['OV-B', -2, 'Completed'], ['OV-C', 0, 'Scheduled'], ['OV-D', 3, 'Scheduled'], ['OV-E', 10, 'Scheduled'], ['OV-F', 1, 'Active']];
    ids = {};
    for (const [index, [code]] of plan.entries()) {
      const day = kolkata(30 + index); // One meeting per date per series.
      ids[code] = ok(await organizer.request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: code, occurrenceDate: day,
        scheduledStartDateTime: day + 'T23:00:00', scheduledEndDateTime: day + 'T23:30:00', meetingStatusId: 82, physicalLocation: code === 'OV-E' ? 'Dock 7' : 'Yard' })).meetingOccurrenceId;
    }
    // Move the meetings to their dates and states directly; the lifecycle rules are tested elsewhere.
    for (const [code, days, state] of plan) {
      const day = kolkata(days), time = days < 0 ? 'T09:00:00' : 'T23:00:00', end = days < 0 ? 'T10:00:00' : 'T23:30:00';
      sql(`UPDATE "MeetingOccurrence" SET "OccurrenceDate"='${day}', "ScheduledStartDateTime"='${day}${time}', "ScheduledEndDateTime"='${day}${end}',
        "MeetingStatusId"=${state === 'Completed' ? 84 : state === 'Active' ? 83 : 82},
        "ActualStartDateTime"=${state === 'Scheduled' ? 'NULL' : "timezone('UTC',now())"}, "ActualEndDateTime"=${state === 'Completed' ? "timezone('UTC',now())" : 'NULL'}
        WHERE "MeetingOccurrenceId"=${ids[code]}`);
    }
  });

  test('overview: counts per view, the featured meeting and the default upcoming order', async () => {
    const data = await page();
    assert.equal(data.today, T); assert.equal(data.view, 'upcoming');
    assert.deepEqual(data.counts, { today: 1, week: 3, upcoming: 4, active: 1, overdue: 1, past: 2, all: 6 });
    assert.equal(data.featured.meetingCode, 'OV-F');
    assert.deepEqual(codes(data), ['OV-F', 'OV-C', 'OV-D', 'OV-E']);
    assert.equal(data.total, 4); assert.equal(data.page, 1); assert.equal(data.pageSize, 20);
    assert.ok(data.items.every(m => m.canManageParticipants === true));
  });

  test('overview: each view returns the right meetings in a useful order', async () => {
    assert.deepEqual(codes(await page('view=today')), ['OV-C']);
    assert.deepEqual(codes(await page('view=week')), ['OV-F', 'OV-C', 'OV-D']);
    assert.deepEqual(codes(await page('view=active')), ['OV-F']);
    const overdue = await page('view=overdue');
    assert.deepEqual(codes(overdue), ['OV-A']); assert.equal(overdue.items[0].isOverdue, true);
    assert.deepEqual(codes(await page('view=past')), ['OV-B', 'OV-A']);
    assert.deepEqual(codes(await page('view=all')), ['OV-F', 'OV-C', 'OV-D', 'OV-E', 'OV-B', 'OV-A']);
  });

  test('overview: status, search and date filters narrow the list; counts stay per view', async () => {
    assert.deepEqual(codes(await page('view=all&status=Completed')), ['OV-B']);
    const search = await page('view=all&search=' + encodeURIComponent(' dock 7 '));
    assert.deepEqual(codes(search), ['OV-E']); assert.equal(search.counts.all, 6);
    assert.deepEqual(codes(await page('view=all&search=' + encodeURIComponent('huddle'))).length, 6);
    assert.deepEqual(codes(await page('view=all&search=' + encodeURIComponent('%'))), [], 'wildcards are searched literally');
    assert.deepEqual(codes(await page('view=all&search=' + encodeURIComponent('OV_'))), [], 'underscores are searched literally');
    assert.deepEqual(codes(await page(`view=all&from=${T}&to=${kolkata(3)}`)), ['OV-F', 'OV-C', 'OV-D']);
    assert.deepEqual(codes(await page(`view=past&from=${kolkata(-3)}`)), ['OV-B']);
  });

  test('overview: pages hold at most pageSize meetings and an out-of-range page shows the last one', async () => {
    const second = await page('view=all&pageSize=2&page=2');
    assert.deepEqual(codes(second), ['OV-D', 'OV-E']); assert.equal(second.total, 6); assert.equal(second.page, 2);
    const beyond = await page('view=all&pageSize=2&page=99');
    assert.deepEqual(codes(beyond), ['OV-B', 'OV-A']); assert.equal(beyond.page, 3);
  });

  test('overview: invalid filters are rejected and a far-off "today" falls back to the server date', async () => {
    for (const query of ['view=bogus', 'pageSize=101', 'page=0', 'status=Overdue', `from=${kolkata(3)}&to=${T}`, 'search=' + 'x'.repeat(101)])
      assert.equal((await organizer.request('MeetingOccurrence/overview?' + query)).status, 400, query);
    const fallback = ok(await organizer.request('MeetingOccurrence/overview?today=2000-01-01'));
    assert.equal(fallback.today, T);
  });

  test('overview: people only see meetings they manage or attend', async () => {
    const bystander = authClient(); ok(await bystander.request('auth/session')); ok(await bystander.request('auth/login', { username: 'overview-bystander', password }));
    const empty = await page('view=all', bystander);
    assert.deepEqual(empty.counts, { today: 0, week: 0, upcoming: 0, active: 0, overdue: 0, past: 0, all: 0 });
    assert.equal(empty.featured, null); assert.deepEqual(empty.items, []);
    ok(await organizer.request('MeetingParticipant', { meetingOccurrenceId: ids['OV-D'], employeeId: 7972, participantRoleId: 92, invitationStatusId: 101, isRequired: 'Y' }));
    const invited = await page('view=all', bystander);
    assert.deepEqual(codes(invited), ['OV-D']); assert.equal(invited.counts.week, 1);
    assert.equal(invited.featured.meetingCode, 'OV-D'); assert.equal(invited.items[0].canManageParticipants, false);
  });
}
