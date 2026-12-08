import assert from 'node:assert/strict';
import { test } from 'node:test';

// Deactivated meeting series and schedules stay visible on request and can be restored by whoever manages them.
export function registerRestoreTests({ request, sql, authClient, createSeries, createSchedule }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const listed = async (path, id, key, client = { request }) => ok(await client.request(path)).filter(x => x[key] === id);

  test('restore: deactivated series and schedules can be listed and restored, in the right order', async () => {
    const series = await createSeries({ title: 'Restorable series' });
    const schedule = await createSchedule({ meetingSeriesId: series.meetingSeriesId });
    const sid = series.meetingSeriesId, kid = schedule.meetingScheduleId;
    ok(await request('MeetingSchedule/' + kid, undefined, 'DELETE'));
    assert.deepEqual(await listed('MeetingSchedule', kid, 'meetingScheduleId'), []);
    assert.equal((await listed('MeetingSchedule?includeInactive=true', kid, 'meetingScheduleId'))[0].isActive, 'N');
    const restored = await request(`MeetingSchedule/${kid}/restore`, undefined, 'POST');
    ok(restored); assert.equal(restored.body.message, 'Schedule restored.');
    assert.equal((await request(`MeetingSchedule/${kid}/restore`, undefined, 'POST')).status, 409);
    assert.equal((await listed('MeetingSchedule', kid, 'meetingScheduleId')).length, 1);

    ok(await request('MeetingSeries/' + sid, undefined, 'DELETE'));
    ok(await request('MeetingSchedule/' + kid, undefined, 'DELETE'));
    assert.deepEqual(await listed('MeetingSeries', sid, 'meetingSeriesId'), []);
    assert.equal((await listed('MeetingSeries?includeInactive=true', sid, 'meetingSeriesId'))[0].isActive, 'N');
    const blocked = await request(`MeetingSchedule/${kid}/restore`, undefined, 'POST');
    assert.equal(blocked.status, 409); assert.match(blocked.body.message, /Restore its meeting series first/);
    assert.match((await request(`MeetingSeries/${sid}/restore`, undefined, 'POST')).body.message, /^Meeting series restored\./);
    ok(await request(`MeetingSchedule/${kid}/restore`, undefined, 'POST'));
    assert.equal(sql(`SELECT s."IsActive"||'|'||c."IsActive"||'|'||s."ModifiedBy" FROM "MeetingSeries" s JOIN "MeetingSchedule" c USING ("MeetingSeriesId") WHERE c."MeetingScheduleId"=${kid}`), 'Y|Y|31');
    for (const path of ['MeetingSeries/999999/restore', 'MeetingSchedule/999999/restore']) assert.equal((await request(path, undefined, 'POST')).status, 404);
  });

  test('restore: organizers cannot see or restore other people\'s deactivated series', async () => {
    const password = 'Synthetic-restore-password-2026!';
    sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (7961,'Restore organizer','RS7961','rs1@example.invalid','N') ON CONFLICT DO NOTHING;`);
    ok(await request('accounts', { employeeId: 7961, username: 'restore-7961', role: 'Organizer', temporaryPassword: password }));
    sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=7961`);
    const organizer = authClient(); ok(await organizer.request('auth/session')); ok(await organizer.request('auth/login', { username: 'restore-7961', password }));
    const series = await createSeries({ title: 'Someone else\'s series' });
    ok(await request('MeetingSeries/' + series.meetingSeriesId, undefined, 'DELETE'));
    assert.deepEqual(await listed('MeetingSeries?includeInactive=true', series.meetingSeriesId, 'meetingSeriesId', organizer), []);
    assert.equal((await organizer.request(`MeetingSeries/${series.meetingSeriesId}/restore`, undefined, 'POST')).status, 404);
    const own = ok(await organizer.request('MeetingSeries', { meetingCodePrefix: 'OWN', title: 'Own series', meetingTypeId: 21, meetingModeId: 11, isRecurring: 'N', isActive: 'Y' }));
    ok(await organizer.request('MeetingSeries/' + own.meetingSeriesId, undefined, 'DELETE'));
    ok(await organizer.request(`MeetingSeries/${own.meetingSeriesId}/restore`, undefined, 'POST'));
  });
}
