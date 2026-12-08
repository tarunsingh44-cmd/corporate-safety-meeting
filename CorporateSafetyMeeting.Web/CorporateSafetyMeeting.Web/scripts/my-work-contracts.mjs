import assert from 'node:assert/strict';
import { test } from 'node:test';

// "My action items" and personal work notices. Uses the action-item fixture (actions-fixture.mjs):
// owner 4001 organizer, member 4002 and second 4003 employees on the meeting, outsider 4004 organizer.
export function registerMyWorkTests({ sql }, fixture) {
  const notices = (employee, kind = 'ActionAssigned') => sql(`SELECT string_agg("MeetingActionItemId"||':'||COALESCE("CreatedBy"::text,'-')||':'||"Note", '|' ORDER BY "Id")
    FROM "WorkNotice" WHERE "EmployeeId"=${employee} AND "Kind"='${kind}'`);
  const queued = item => sql(`SELECT count(*) FROM "MeetingEmailDelivery" e JOIN "WorkNotice" w ON w."Id"=e."WorkNoticeId" WHERE w."MeetingActionItemId"=${item}`);
  let mine;

  test('my work: assigning an action notifies the new assignee once and queues an email', async () => {
    const f = fixture();
    sql(`DELETE FROM "MeetingEmailDelivery" WHERE "WorkNoticeId" IS NOT NULL; DELETE FROM "WorkNotice";`);
    mine = (await f.create({ actionDescription: 'Replace the cracked guard on press 3.', targetDate: '2026-11-20' })).item;
    assert.equal(notices(4002), `${mine.meetingActionItemId}:4001:Replace the cracked guard on press 3.`);
    assert.equal(queued(mine.meetingActionItemId), '1');
    // Editing other fields does not notify again; giving it to someone else notifies them.
    let other = (await f.create({ actionDescription: 'Brief the night shift.', targetDate: '2099-01-10' })).item;
    other = f.ok(await f.owner.request('MeetingActionItem/' + other.meetingActionItemId, { ...f.body({ actionDescription: 'Brief the night shift.', targetDate: '2099-01-11' }), version: other.version }, 'PUT')).item;
    assert.equal(sql(`SELECT count(*) FROM "WorkNotice" WHERE "MeetingActionItemId"=${other.meetingActionItemId}`), '1');
    f.ok(await f.owner.request('MeetingActionItem/' + other.meetingActionItemId, { ...f.body({ actionDescription: 'Brief the night shift.', targetDate: '2099-01-11', assignedToEmployeeId: 4003 }), version: other.version }, 'PUT'));
    assert.equal(notices(4003), `${other.meetingActionItemId}:4001:Brief the night shift.`);
  });

  test('my work: employees see their own actions across meetings, with the same allowed actions, and their notices', async () => {
    const f = fixture();
    const page = f.ok(await f.member.request('my-work'));
    const ids = page.actions.map(a => a.view.item.meetingActionItemId);
    assert.ok(ids.includes(mine.meetingActionItemId));
    assert.ok(page.actions.every(a => a.view.item.assignedToEmployeeId === 4002), 'only my own assignments');
    const entry = page.actions.find(a => a.view.item.meetingActionItemId === mine.meetingActionItemId);
    assert.equal(entry.meetingTitle, 'Safety follow-up briefing'); assert.equal(entry.meetingCode, f.initial.meetingCode);
    assert.equal(entry.view.isOverdue, true); assert.deepEqual(entry.view.allowedActions, ['start', 'complete']);
    const firstDone = page.actions.findIndex(a => !['Open', 'In Progress'].includes(a.view.item.statusName));
    assert.ok(firstDone === -1 || page.actions.slice(firstDone).every(a => !['Open', 'In Progress'].includes(a.view.item.statusName)), 'open work first');
    // Two assignments so far: this one and the night-shift briefing, which has since moved to someone else.
    assert.deepEqual(page.notices.map(n => n.kind), ['ActionAssigned', 'ActionAssigned']); assert.equal(page.unreadNotices, 2);
    const notice = page.notices.find(n => n.meetingActionItemId === mine.meetingActionItemId);
    assert.equal(notice.fromName, 'Asha Rao'); assert.equal(notice.readOn, null); assert.equal(notice.meetingTitle, 'Safety follow-up briefing'); assert.equal(notice.targetDate, '2026-11-20');
    // The action can be started from here through the normal transition endpoint.
    const started = f.ok(await f.transition(f.member, mine, 'start', '')).item;
    assert.equal(started.statusName, 'In Progress');
    const counts = f.ok(await f.member.request('my-work/counts'));
    assert.equal(counts.openActions, Number(sql(`SELECT count(*) FROM "MeetingActionItem" a JOIN "ActionItemStatusMaster" s USING ("ActionItemStatusId")
      WHERE a."AssignedToEmployeeId"=4002 AND a."IsDeleted"='N' AND a."ClosedOn" IS NULL AND s."StatusName" IN ('Open','In Progress')`)));
    assert.ok(counts.overdueActions >= 1); assert.equal(counts.unreadNotices, 2); assert.equal(typeof counts.unreadInbox, 'number');
    // Outsiders have nothing; signed-out callers are refused.
    const outsider = f.ok(await f.outsider.request('my-work'));
    assert.deepEqual([outsider.actions, outsider.notices, outsider.unreadNotices], [[], [], 0]);
  });

  test('my work: notices are marked read only by their recipient', async () => {
    const f = fixture();
    const id = Number(sql(`SELECT "Id" FROM "WorkNotice" WHERE "EmployeeId"=4002 ORDER BY "Id" DESC LIMIT 1`));
    assert.equal(f.ok(await f.second.request(`my-work/notices/${id}/read`, undefined, 'POST')), 0);
    assert.equal(sql(`SELECT "ReadOn" IS NULL FROM "WorkNotice" WHERE "Id"=${id}`), 't');
    assert.equal((await f.member.request(`my-work/notices/${id}/read`, undefined, 'POST', { csrf: false })).status, 403);
    assert.equal(f.ok(await f.member.request(`my-work/notices/${id}/read`, undefined, 'POST')), 1);
    assert.equal(f.ok(await f.member.request(`my-work/notices/${id}/read`, undefined, 'POST')), 0);
    assert.equal(f.ok(await f.second.request('my-work/notices/read-all', undefined, 'POST')), 1);
    assert.equal(f.ok(await f.second.request('my-work/counts')).unreadNotices, 0);
    assert.equal((await f.member.request('my-work/notices?beforeId=0')).status, 400);
  });
}
