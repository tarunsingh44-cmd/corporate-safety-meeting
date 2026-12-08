import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agendaFixture } from './agenda-fixture.mjs';

export function registerAgendaTests(context) {
  let f, item, second; const { request, sql, authClient } = context;
  const page = async (client = f.owner, id = f.initial.meetingOccurrenceId) => f.ok(await client.request('MeetingAgenda/occurrence/' + id));
  const row = async id => f.ok(await f.owner.request('MeetingAgenda/' + id));
  const order = items => ({ items: items.map(({ meetingAgendaId, version }) => ({ meetingAgendaId, version })) });
  test('agenda: owner creates a validated pending topic with authenticated audit and local UTC clocks', async () => {
    f = await agendaFixture(context);
    item = f.ok(await f.owner.request('MeetingAgenda', f.body({ agendaTitle: '  Review safety observations  ', createdBy: 31, agendaStatusId: 151 })));
    assert.equal(item.agendaTitle, 'Review safety observations'); assert.equal(item.createdBy, 2001); assert.equal(item.statusName, 'Pending'); assert.equal(item.presenterName, 'Mira Patel');
    assert.ok(Math.abs(Date.now() - Date.parse(item.createdOn + 'Z')) < 10000); assert.match(item.version, /^\d+$/);
    assert.equal(sql(`SELECT "ChangedBy" FROM "MeetingAuditLog" WHERE "EntityName"='MeetingAgenda' AND "EntityId"=${item.meetingAgendaId} ORDER BY "MeetingAuditLogId" DESC LIMIT 1`), '2001');
    const p = await page(); assert.equal(p.canEdit, true); assert.equal(p.scheduledMinutes, 60); assert.equal(p.items.length, 1); assert.ok(p.presenters.some(e => e.employeeId === 2002));
    assert.ok(!JSON.stringify(p.presenters).includes('@')); assert.equal((await request('MeetingAgenda/occurrence/999999')).status, 404);
  });
  test('agenda: invalid fields, unavailable presenters and non-pending status cannot persist', async () => {
    for (const changes of [{ agendaTitle: ' ' }, { agendaTitle: 'x'.repeat(301) }, { sequenceNo: 0 }, { sequenceNo: 1.5 }, { estimatedMinutes: 0 }, { estimatedMinutes: 1441 }, { presenterEmployeeId: 32 }, { presenterEmployeeId: 999999 }, { agendaStatusId: 152 }, { agendaStatusId: 153 }, { agendaDescription: 'x'.repeat(10001) }, { remarks: 'x'.repeat(501) }])
      assert.equal((await f.owner.request('MeetingAgenda', f.body({ sequenceNo: 2, ...changes }))).status, 400, JSON.stringify(changes));
    assert.equal((await page()).items.length, 1);
    assert.equal((await f.owner.request('MeetingAgenda', f.body({ sequenceNo: 2 }), 'POST', { csrf: false })).status, 403);
    assert.equal((await f.owner.request('MeetingAgenda/' + item.meetingAgendaId, f.body(), 'PUT')).status, 400);
  });
  test('agenda: reads are occurrence-scoped, hosts cannot edit, outsiders cannot inspect or move items', async () => {
    const personal = await page(f.member); assert.equal(personal.canEdit, false); assert.equal(personal.canViewRemoved, false); assert.deepEqual(personal.presenters, []); assert.equal(personal.items.length, 1);
    f.ok(await f.member.request('MeetingAgenda/' + item.meetingAgendaId));
    for (const path of ['MeetingAgenda/' + item.meetingAgendaId, 'MeetingAgenda/occurrence/' + f.initial.meetingOccurrenceId]) {
      assert.equal((await f.outsider.request(path)).status, 404); assert.equal((await authClient().request(path)).status, 401);
    }
    assert.deepEqual(f.ok(await f.outsider.request('MeetingAgenda')), []);
    for (const [path, body, method] of [['MeetingAgenda',f.body({ sequenceNo: 2 }),'POST'],['MeetingAgenda/' + item.meetingAgendaId,{ ...f.body(), version: item.version },'PUT'],['MeetingAgenda/' + item.meetingAgendaId,{ version: item.version, reason: 'Remove' },'DELETE'],['MeetingAgenda/' + item.meetingAgendaId + '/restore',{ version: item.version },'POST'],['MeetingAgenda/occurrence/' + f.initial.meetingOccurrenceId + '/reorder',order([item]),'POST']]) {
      assert.equal((await f.member.request(path, body, method)).status, 403);
      assert.equal((await f.outsider.request(path, body, method)).status, 404);
    }
    assert.equal((await f.owner.request('MeetingAgenda/' + item.meetingAgendaId, { ...f.body({ meetingOccurrenceId: 999999 }), version: item.version }, 'PUT')).status, 400);
    f.ok(await f.owner.request('MeetingParticipant/' + f.initial.assignment.meetingParticipantId, undefined, 'DELETE'));
    assert.equal((await f.member.request('MeetingAgenda/occurrence/' + f.initial.meetingOccurrenceId)).status, 404);
    f.ok(await f.owner.request('MeetingParticipant/' + f.initial.assignment.meetingParticipantId + '/restore', {}));
  });
  test('agenda: duplicate positions and concurrent edits are rejected without losing the winning save', async () => {
    assert.equal((await f.owner.request('MeetingAgenda', f.body())).status, 409);
    const race = await Promise.all(['First race title','Second race title'].map(agendaTitle => f.owner.request('MeetingAgenda/' + item.meetingAgendaId, { ...f.body({ agendaTitle }), version: item.version }, 'PUT')));
    assert.deepEqual(race.map(r => r.status).sort(), [200,409]);
    const previous = item; item = await row(item.meetingAgendaId); assert.notEqual(item.version, previous.version); assert.equal(item.createdOn, previous.createdOn); assert.equal(item.modifiedBy, 2001);
    const creates = await Promise.all([1,2].map(() => f.owner.request('MeetingAgenda', f.body({ sequenceNo: 2, agendaTitle: 'Review training needs', estimatedMinutes: null, presenterEmployeeId: null }))));
    assert.deepEqual(creates.map(r => r.status).sort(), [200,409]); second = f.ok(creates.find(r => r.status === 200));
  });
  test('agenda: reorder validates the complete snapshot and changes every position atomically', async () => {
    const endpoint = 'MeetingAgenda/occurrence/' + f.initial.meetingOccurrenceId + '/reorder';
    for (const items of [[item],[item,item],[item,{ ...second, version: '1' }],[item,{ ...second, meetingAgendaId: 999999 }]]) assert.equal((await f.owner.request(endpoint, order(items))).status, 409);
    f.ok(await f.owner.request(endpoint, order([second,item])));
    const items = (await page()).items; assert.deepEqual(items.map(x => x.meetingAgendaId), [second.meetingAgendaId,item.meetingAgendaId]); assert.deepEqual(items.map(x => x.sequenceNo), [1,2]);
    assert.equal((await f.owner.request(endpoint, order([item,second]))).status, 409);
    item = items[1]; second = items[0];
  });
  test('agenda: remove and restore retain identity, audit and reused-position safety', async () => {
    assert.equal((await f.owner.request('MeetingAgenda/' + item.meetingAgendaId, { version: item.version, reason: ' ' }, 'DELETE')).status, 400);
    const created = item.createdOn;
    item = f.ok(await f.owner.request('MeetingAgenda/' + item.meetingAgendaId, { version: item.version, reason: '  Consolidate the discussion  ' }, 'DELETE'));
    assert.equal(item.isDeleted, 'Y'); assert.equal(item.deletedBy, 2001); assert.equal(item.deleteReason, 'Consolidate the discussion');
    assert.equal((await f.member.request('MeetingAgenda/' + item.meetingAgendaId)).status, 404); assert.equal((await page(f.member)).items.length, 1); assert.equal((await page()).items.length, 2);
    f.ok(await f.owner.request('MeetingAgenda', f.body({ sequenceNo: 2, agendaTitle: 'New safety topic' })));
    item = f.ok(await f.owner.request('MeetingAgenda/' + item.meetingAgendaId + '/restore', { version: item.version }));
    assert.equal(item.createdOn, created); assert.equal(item.isDeleted, 'N'); assert.equal(item.sequenceNo, 3); assert.equal(item.deleteReason, 'Consolidate the discussion');
    assert.equal((await f.owner.request('MeetingAgenda/' + item.meetingAgendaId + '/restore', { version: item.version })).status, 409);
    assert.equal(sql(`SELECT count(*) FROM "MeetingAuditLog" WHERE "EntityName"='MeetingAgenda' AND "EntityId"=${item.meetingAgendaId} AND "ActionType" IN ('AgendaAdded','AgendaUpdated','AgendaReordered','AgendaRemoved','AgendaRestored')`), '5');
  });
  test('agenda: inactive presenters remain readable, but cannot be newly assigned or restored', async () => {
    sql(`UPDATE "Employees" SET "IsDeleted"='Y' WHERE "EmployeeId"=2002`);
    try {
      item = f.ok(await f.owner.request('MeetingAgenda/' + item.meetingAgendaId, { ...f.body({ sequenceNo: item.sequenceNo }), version: item.version }, 'PUT'));
      assert.equal(item.presenterActive, false); assert.equal(item.presenterName, 'Mira Patel');
      item = f.ok(await f.owner.request('MeetingAgenda/' + item.meetingAgendaId, { version: item.version, reason: 'Presenter unavailable' }, 'DELETE'));
      assert.equal((await f.owner.request('MeetingAgenda/' + item.meetingAgendaId + '/restore', { version: item.version })).status, 400);
    } finally { sql(`UPDATE "Employees" SET "IsDeleted"='N' WHERE "EmployeeId"=2002`); }
    item = f.ok(await f.owner.request('MeetingAgenda/' + item.meetingAgendaId + '/restore', { version: item.version }));
  });
  test('agenda: missing Pending configuration fails safely', async () => {
    sql(`UPDATE "AgendaStatusMaster" SET "IsDeleted"='Y' WHERE "AgendaStatusId"=151`);
    try { assert.equal((await page()).canEdit, false); assert.equal((await f.owner.request('MeetingAgenda', f.body({ sequenceNo: 9 }))).status, 409); }
    finally { sql(`UPDATE "AgendaStatusMaster" SET "IsDeleted"='N' WHERE "AgendaStatusId"=151`); }
  });
  test('agenda: start races serialize with planning and completed, cancelled, inactive or legacy states are read-only', async () => {
    const raceMeeting = await f.meeting(), id = raceMeeting.meetingOccurrenceId;
    const [start, create] = await Promise.all([f.owner.request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: id }), f.owner.request('MeetingAgenda', f.body({ meetingOccurrenceId: id }))]);
    f.ok(start); assert.ok([200,409].includes(create.status), JSON.stringify(create.body)); assert.equal((await page(f.owner, id)).canEdit, false);
    f.ok(await f.owner.request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: f.initial.meetingOccurrenceId }));
    assert.equal((await page()).canEdit, false);
    for (const status of [83,84,85,86,999]) {
      if (status !== 999) sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=${status} WHERE "MeetingOccurrenceId"=${f.initial.meetingOccurrenceId}`);
      else sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=82 WHERE "MeetingOccurrenceId"=${f.initial.meetingOccurrenceId}`); // Scheduled with actual-start history.
      for (const [path, body, method] of [['MeetingAgenda',f.body({ sequenceNo: 99 }),'POST'],['MeetingAgenda/' + item.meetingAgendaId,{ ...f.body({ sequenceNo: item.sequenceNo }), version: item.version },'PUT'],['MeetingAgenda/' + item.meetingAgendaId,{ version: item.version, reason: 'Locked' },'DELETE'],['MeetingAgenda/' + item.meetingAgendaId + '/restore',{ version: item.version },'POST'],['MeetingAgenda/occurrence/' + f.initial.meetingOccurrenceId + '/reorder',order((await page()).items),'POST']])
        assert.equal((await f.owner.request(path, body, method)).status, 409, path + ' ' + status);
      assert.equal((await page()).canEdit, false);
    }
    const fresh = await f.meeting(); sql(`UPDATE "MeetingSeries" SET "IsActive"='N' WHERE "MeetingSeriesId"=${f.series.meetingSeriesId}`);
    assert.equal((await page(f.owner, fresh.meetingOccurrenceId)).canEdit, false);
    assert.equal((await f.owner.request('MeetingAgenda', f.body({ meetingOccurrenceId: fresh.meetingOccurrenceId }))).status, 409);
  });
}
