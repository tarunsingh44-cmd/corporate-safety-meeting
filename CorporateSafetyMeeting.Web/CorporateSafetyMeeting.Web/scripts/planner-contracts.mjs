import assert from 'node:assert/strict';
import { test } from 'node:test';

// One-page meeting planning, series default participant lists and adding several people at once.
// Runs inside the disposable contract-test database (masters: roles 91 Host / 92 Participant, invitation 101 Pending,
// modes 11 Online / 12 Physical / 13 Hybrid / 14 deleted, types 21 recurring / 22 once-only / 23 deleted, frequencies 71-75).
export function registerPlannerTests({ request, sql, authClient }) {
  const base = 7500;
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-planner-password-2026!';
  const users = {};
  const ist = offsetDays => new Date(Date.now() + 330 * 60000 + offsetDays * 86400000).toISOString().slice(0, 10); // Asia/Kolkata date
  // The first date at least `after` days ahead that falls on the given weekday (0 = Sunday).
  const nextWeekday = (day, after = 2) => { for (let i = after; ; i++) if (new Date(ist(i) + 'T00:00:00Z').getUTCDay() === day) return ist(i); };
  const plan = overrides => ({
    title: 'Quarterly fire drill review', meetingTypeId: 21, meetingModeId: 11, date: ist(1), startTime: '10:00:00', endTime: '11:00:00',
    timeZone: 'Asia/Kolkata', physicalLocation: null, repeat: null, hostEmployeeId: base + 1, participantIds: [base + 2, base + 3], ...overrides
  });
  const counts = () => ['MeetingSeries', 'MeetingSchedule', 'MeetingRecurrence', 'MeetingOccurrence', 'MeetingParticipant', 'MeetingSeriesParticipant']
    .map(table => sql(`SELECT count(*) FROM "${table}";`));
  const people = occurrenceId => sql(`SELECT string_agg("EmployeeId"||':'||"ParticipantRoleId"||':'||"InvitationStatusId"||':'||"IsRequired"||':'||"IsDeleted", ',' ORDER BY "EmployeeId")
    FROM "MeetingParticipant" WHERE "MeetingOccurrenceId"=${occurrenceId}`);
  let oneOff, weekly;

  test('planner: fixture accounts', async () => {
    sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
      (${base + 1},'Planner organizer','PLN${base + 1}','pln1@example.invalid','N'),(${base + 2},'Planner member A','PLN${base + 2}','pln2@example.invalid','N'),
      (${base + 3},'Planner member B','PLN${base + 3}','pln3@example.invalid','N'),(${base + 4},'Planner member C','PLN${base + 4}','pln4@example.invalid','N'),
      (${base + 5},'Planner member D','PLN${base + 5}','pln5@example.invalid','N'),(${base + 6},'Second organizer','PLN${base + 6}','pln6@example.invalid','N');`);
    for (const [id, role, name] of [[base + 1, 'Organizer', 'organizer'], [base + 3, 'Employee', 'employee'], [base + 6, 'Organizer', 'other']]) {
      ok(await request('accounts', { employeeId: id, username: 'planner-' + id, role, temporaryPassword: password }));
      sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
      const client = authClient(); ok(await client.request('auth/session')); ok(await client.request('auth/login', { username: 'planner-' + id, password }));
      users[name] = client;
    }
  });

  test('planner: invalid plans are rejected and leave nothing behind, even when the last step fails', async () => {
    const before = counts();
    const tuesday = nextWeekday(2);
    for (const changes of [{ title: ' ' }, { title: 'x'.repeat(301) }, { meetingModeId: 14 }, { meetingTypeId: 23 }, { meetingModeId: 12 },
      { meetingModeId: 13, physicalLocation: ' ' }, { endTime: '09:00:00' }, { timeZone: 'Not/AZone' }, { date: ist(-1) }, { date: ist(0), startTime: '00:00:00', endTime: '00:01:00' },
      { hostEmployeeId: 32 }, { participantIds: [999999] }, { participantIds: [0] },
      { meetingTypeId: 22, repeat: { recurrenceFrequencyId: 71, repeatInterval: 1, recurrenceEndType: 'Occurrences', totalOccurrences: 3 } },
      { repeat: { recurrenceFrequencyId: 72, repeatInterval: 1, recurrenceEndType: 'Occurrences', totalOccurrences: 3 } },
      { repeat: { recurrenceFrequencyId: 76, repeatInterval: 1, recurrenceEndType: 'Occurrences', totalOccurrences: 3 } },
      { repeat: { recurrenceFrequencyId: 71, repeatInterval: 1, recurrenceEndType: 'Date', endDate: ist(-1) } },
      // Passes every earlier step; generation then finds no Monday between this Tuesday and itself.
      { date: tuesday, repeat: { recurrenceFrequencyId: 72, repeatInterval: 1, daysOfWeek: 'Monday', recurrenceEndType: 'Date', endDate: tuesday } }]) {
      const result = await request('planner/meetings', plan(changes));
      assert.equal(result.status, 400, JSON.stringify(changes) + ' ' + JSON.stringify(result.body));
    }
    assert.equal((await users.employee.request('planner/meetings', plan())).status, 403);
    assert.equal((await authClient().request('planner/meetings', plan())).status, 401);
    assert.equal((await request('planner/meetings', plan(), 'POST', { csrf: false })).status, 403);
    assert.deepEqual(counts(), before);
  });

  test('planner: a one-off meeting is created in one step with host and participants', async () => {
    const response = await request('planner/meetings', plan({ participantIds: [base + 2, base + 3, base + 3, base + 1] }));
    oneOff = ok(response);
    assert.match(response.body.message, /^Meeting QFDR-\d{6,} is scheduled with 3 participants\. Invitations have not been sent yet\.$/);
    assert.equal(oneOff.meetingCount, 1); assert.equal(oneOff.participantCount, 3); assert.equal(oneOff.meetingCodePrefix, 'QFDR');
    assert.equal(oneOff.first.meetingOccurrenceId, oneOff.last.meetingOccurrenceId);
    assert.equal(oneOff.first.scheduledStartDateTime, `${ist(1)}T10:00:00`);
    const id = oneOff.first.meetingOccurrenceId;
    assert.equal(sql(`SELECT s."IsRecurring"||'|'||s."CreatedBy"||'|'||sc."OnlineMeetingEnabled"||'|'||sc."TimeZone"||'|'||o."TimeZone"||'|'||st."StatusName"
      FROM "MeetingOccurrence" o JOIN "MeetingSeries" s USING ("MeetingSeriesId") JOIN "MeetingSchedule" sc USING ("MeetingSeriesId")
      JOIN "MeetingStatusMaster" st USING ("MeetingStatusId") WHERE o."MeetingOccurrenceId"=${id}`), 'N|31|Y|Asia/Kolkata|Asia/Kolkata|Scheduled');
    assert.equal(people(id), `${base + 1}:91:101:Y:N,${base + 2}:92:101:Y:N,${base + 3}:92:101:Y:N`);
    assert.equal(sql(`SELECT count(*) FROM "MeetingSeriesParticipant" WHERE "MeetingSeriesId"=${oneOff.meetingSeriesId}`), '3');
    assert.equal(sql(`SELECT count(*) FROM "MeetingRecurrence" WHERE "MeetingSeriesId"=${oneOff.meetingSeriesId}`), '0');
    // The participants see it on their normal pages; the given prefix is kept.
    ok(await users.employee.request('MeetingOccurrence/' + id));
    assert.equal(ok(await request('planner/meetings', plan({ title: 'Prefix kept', meetingCodePrefix: ' FIRE ', participantIds: [] }))).meetingCodePrefix, 'FIRE');
  });

  test('planner: an organizer plans a weekly physical series; every meeting gets the same people', async () => {
    const monday = nextWeekday(1);
    const response = await users.organizer.request('planner/meetings', plan({
      title: 'Line 4 toolbox talk', meetingModeId: 12, physicalLocation: ' Line 4 canteen ', hostEmployeeId: base + 1, participantIds: [base + 2],
      date: monday, repeat: { recurrenceFrequencyId: 72, repeatInterval: 1, daysOfWeek: 'Thursday,Monday', recurrenceEndType: 'Occurrences', totalOccurrences: 6 }
    }));
    weekly = ok(response);
    assert.equal(weekly.meetingCount, 6); assert.equal(weekly.participantCount, 2); assert.equal(weekly.rollingYear, false);
    assert.match(response.body.message, /^6 meetings are scheduled with 2 participants\./);
    assert.equal(weekly.first.scheduledStartDateTime, `${monday}T10:00:00`);
    const lastDate = new Date(monday + 'T00:00:00Z'); lastDate.setUTCDate(lastDate.getUTCDate() + 17); // Mon, Thu x3 -> third Thursday
    assert.equal(weekly.last.scheduledStartDateTime, `${lastDate.toISOString().slice(0, 10)}T10:00:00`);
    assert.equal(sql(`SELECT s."IsRecurring"||'|'||s."CreatedBy"||'|'||sc."OnlineMeetingEnabled"||'|'||sc."PhysicalLocation"||'|'||r."DaysOfWeek"
      FROM "MeetingSeries" s JOIN "MeetingSchedule" sc USING ("MeetingSeriesId") JOIN "MeetingRecurrence" r USING ("MeetingSeriesId")
      WHERE s."MeetingSeriesId"=${weekly.meetingSeriesId}`), `Y|${base + 1}|N|Line 4 canteen|Monday,Thursday`);
    assert.equal(sql(`SELECT count(DISTINCT p."MeetingOccurrenceId")||'|'||count(*) FROM "MeetingParticipant" p JOIN "MeetingOccurrence" o USING ("MeetingOccurrenceId")
      WHERE o."MeetingSeriesId"=${weekly.meetingSeriesId}`), '6|12');
    // The organizer manages what they planned through the existing pages.
    ok(await users.organizer.request('MeetingSeries/' + weekly.meetingSeriesId));
    const page = ok(await users.organizer.request(`planner/series/${weekly.meetingSeriesId}/people`));
    assert.equal(page.upcomingMeetings, 6);
    assert.deepEqual(page.people.map(p => [p.employeeId, p.participantRoleName, p.isRequired, p.archived]),
      [[base + 2, 'Participant', 'Y', false], [base + 1, 'Host', 'Y', false]]);
  });

  test('planner: the default list adds people to upcoming meetings and to meetings generated later', async () => {
    const seriesId = weekly.meetingSeriesId;
    const meetings = sql(`SELECT string_agg("MeetingOccurrenceId"::text, ',' ORDER BY "OccurrenceDate") FROM "MeetingOccurrence" WHERE "MeetingSeriesId"=${seriesId}`).split(',');
    // A cancelled meeting is left alone.
    sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=85, "CancelledOn"=now(), "CancelledBy"=31, "CancellationReason"='Plant shutdown' WHERE "MeetingOccurrenceId"=${meetings[5]}`);
    const added = await users.organizer.request(`planner/series/${seriesId}/people`, { employeeIds: [base + 4, base + 5, base + 4], participantRoleId: 92, isRequired: 'N', applyToUpcoming: true });
    assert.deepEqual(ok(added), { added: 10, restored: 0, alreadyListed: 0, addedToList: 2, meetingsUpdated: 5 });
    assert.match(added.body.message, /^2 people added to the default list\. New meetings in this series will include them\. Added to 5 upcoming meetings\./);
    assert.equal(people(meetings[0]), `${base + 1}:91:101:Y:N,${base + 2}:92:101:Y:N,${base + 4}:92:101:N:N,${base + 5}:92:101:N:N`);
    assert.equal(people(meetings[5]), `${base + 1}:91:101:Y:N,${base + 2}:92:101:Y:N`);
    // Someone removed from one meeting comes back when they are added to the upcoming meetings again.
    const removed = sql(`SELECT "MeetingParticipantId" FROM "MeetingParticipant" WHERE "MeetingOccurrenceId"=${meetings[1]} AND "EmployeeId"=${base + 4}`);
    ok(await users.organizer.request(`MeetingParticipant/${removed}?deletedBy=${base + 1}`, undefined, 'DELETE'));
    assert.deepEqual(ok(await users.organizer.request(`planner/series/${seriesId}/people`, { employeeIds: [base + 4], participantRoleId: 92, isRequired: 'N', applyToUpcoming: true })),
      { added: 0, restored: 1, alreadyListed: 1, addedToList: 0, meetingsUpdated: 1 });
    assert.equal(sql(`SELECT "IsDeleted"||'|'||"MeetingParticipantId" FROM "MeetingParticipant" WHERE "MeetingOccurrenceId"=${meetings[1]} AND "EmployeeId"=${base + 4}`), `N|${removed}`);
    // Taking someone off the list keeps them on existing meetings, but new meetings no longer include them.
    ok(await users.organizer.request(`planner/series/${seriesId}/people/${base + 5}`, undefined, 'DELETE'));
    assert.equal((await users.organizer.request(`planner/series/${seriesId}/people/${base + 5}`, undefined, 'DELETE')).status, 404);
    assert.match(people(meetings[0]), new RegExp(`${base + 5}:92:101:N:N`));
    const recurrence = sql(`SELECT "MeetingRecurrenceId" FROM "MeetingRecurrence" WHERE "MeetingSeriesId"=${seriesId}`);
    ok(await users.organizer.request('MeetingRecurrence/' + recurrence, { meetingSeriesId: seriesId, recurrenceFrequencyId: 72, repeatInterval: 1,
      daysOfWeek: 'Monday,Thursday', dayOfMonth: null, monthOfYear: null, recurrenceEndType: 'Occurrences', endDate: null, totalOccurrences: 8 }, 'PUT'));
    assert.equal(ok(await users.organizer.request(`MeetingOccurrence/generate/${seriesId}?createdBy=${base + 1}`, undefined, 'POST')), 2);
    const newest = sql(`SELECT "MeetingOccurrenceId" FROM "MeetingOccurrence" WHERE "MeetingSeriesId"=${seriesId} ORDER BY "OccurrenceDate" DESC LIMIT 1`);
    assert.equal(people(newest), `${base + 1}:91:101:Y:N,${base + 2}:92:101:Y:N,${base + 4}:92:101:N:N`);
  });

  test('planner: several people are added to one meeting at once', async () => {
    const id = oneOff.first.meetingOccurrenceId;
    const before = people(id);
    for (const body of [{ employeeIds: [], participantRoleId: 92 }, { employeeIds: [base + 4], participantRoleId: 93 }, { employeeIds: [32], participantRoleId: 92 },
      { employeeIds: [999999], participantRoleId: 92 }, { employeeIds: [base + 4], participantRoleId: 92, isRequired: 'X' }])
      assert.equal((await request(`planner/meetings/${id}/people`, body)).status, 400, JSON.stringify(body));
    assert.equal(people(id), before);
    const removed = sql(`SELECT "MeetingParticipantId" FROM "MeetingParticipant" WHERE "MeetingOccurrenceId"=${id} AND "EmployeeId"=${base + 3}`);
    ok(await request(`MeetingParticipant/${removed}?deletedBy=31`, undefined, 'DELETE'));
    const result = await request(`planner/meetings/${id}/people`, { employeeIds: [base + 4, base + 5, base + 2, base + 3], participantRoleId: 92, isRequired: 'Y' });
    assert.deepEqual(ok(result), { added: 2, restored: 1, alreadyListed: 1, addedToList: 0, meetingsUpdated: 0 });
    assert.equal(result.body.message, '2 participants added, 1 removed participant restored, 1 person already on the list. No invitation has been sent.');
    assert.equal(people(id), `${base + 1}:91:101:Y:N,${base + 2}:92:101:Y:N,${base + 3}:92:101:Y:N,${base + 4}:92:101:Y:N,${base + 5}:92:101:Y:N`);
    assert.equal(ok(await request(`planner/meetings/${id}/people`, { employeeIds: [base + 4], participantRoleId: 92 })).alreadyListed, 1);
    assert.equal((await request('planner/meetings/999999/people', { employeeIds: [base + 4], participantRoleId: 92 })).status, 404);
  });

  test('planner: employees and other organizers cannot use series or meetings they do not manage', async () => {
    const seriesPath = `planner/series/${oneOff.meetingSeriesId}/people`;
    const body = { employeeIds: [base + 4], participantRoleId: 92 };
    assert.equal((await users.employee.request(seriesPath)).status, 403);
    assert.equal((await users.employee.request(`planner/meetings/${oneOff.first.meetingOccurrenceId}/people`, body)).status, 403);
    // The administrator's series is invisible to an organizer who did not create it, and vice versa for another organizer.
    assert.equal((await users.organizer.request(seriesPath)).status, 404);
    assert.equal((await users.organizer.request(seriesPath, body)).status, 404);
    // The organizer hosts that meeting, so they can see it (403, not 404) but not change its participant list.
    assert.equal((await users.organizer.request(`planner/meetings/${oneOff.first.meetingOccurrenceId}/people`, body)).status, 403);
    assert.equal((await users.other.request(`planner/meetings/${oneOff.first.meetingOccurrenceId}/people`, body)).status, 404);
    assert.equal((await users.other.request(`planner/series/${weekly.meetingSeriesId}/people/${base + 2}`, undefined, 'DELETE')).status, 404);
    assert.equal((await request('planner/series/999999/people')).status, 404);
    ok(await request(`planner/series/${weekly.meetingSeriesId}/people`)); // Administrators see every series.
  });
}
