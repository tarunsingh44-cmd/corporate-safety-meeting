import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chatFixture } from './facility-chat-contracts.mjs';
import { pdf, uploadDocument } from './chat-document-fixture.mjs';
import { isolatedFetch } from './auth-client.mjs';
import { connectRoom, eventually } from './room-client.mjs';

export function registerChatGroupTests(context) {
  let f, owner, manager, other, g;
  const detail = (user, id = g.id) => user.request('facility-chat/groups/' + id);
  const change = async (user, action, extra = {}, version) =>
    user.request('facility-chat/groups/' + g.id + '/change', {
      version: version ?? f.ok(await detail(user)).version,
      action,
      ...extra,
    });
  const create = async (user, extra = {}) =>
    user.request('facility-chat/groups', {
      sourceChannelId: f.teamChannel.id,
      name: 'Inspection working group',
      employeeIds: [10401],
      shareHistoryConfirmed: true,
      ...extra,
    });
  test('chat groups: explicit membership, source scope, history consent and repeatable migration protect creation', async () => {
    f = await chatFixture(context, 10400);
    [manager, owner, other] = f.users;
    context.sql(
      readFileSync(
        resolve(
          '../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API/Database/014-chat-groups.sql',
        ),
        'utf8',
      ),
    );
    assert.equal((await create(owner, { employeeIds: [10403] })).status, 400);
    assert.equal((await create(owner, { shareHistoryConfirmed: false })).status, 400);
    assert.equal((await create(owner, { employeeIds: [10401, 10401] })).status, 400);
    assert.equal((await create(owner, { employeeIds: [10402] })).status, 400);
    assert.equal((await create(other)).status, 404);
    const noCsrf = await owner.request(
      'facility-chat/groups',
      {
        sourceChannelId: f.teamChannel.id,
        name: 'Forbidden',
        employeeIds: [10401],
        shareHistoryConfirmed: true,
      },
      'POST',
      { csrf: false },
    );
    assert.equal(noCsrf.status, 403);
    g = f.ok(await create(owner));
    assert.equal(g.kind, 'Group');
    assert.equal(f.ok(await detail(owner)).role, 'Owner');
    assert.equal(f.ok(await detail(manager)).role, 'Member');
    assert.equal((await detail(other)).status, 404);
    assert.equal((await context.request('facility-chat/groups/' + g.id)).status, 404);
    assert.ok(
      !f.ok(await context.request('facility-chat/admin')).channels.some((c) => c.id === g.id),
    );
    assert.equal((await create(owner, { sourceChannelId: g.id })).status, 403);
    assert.equal(
      (await owner.request('facility-chat/channels/' + g.id + '/direct', { employeeId: 10401 }))
        .status,
      403,
    );
    assert.equal(
      f.ok(await owner.request('facility-chat/groups/candidates/' + f.teamChannel.id)).people
        .length,
      2,
    );
    await f.assign(10403, f.team.id, false);
    assert.equal(
      (await detail(other)).status,
      404,
      'Source membership alone must not grant group access',
    );
  });
  test('chat groups: owner and manager boundaries, version conflicts and retained membership history', async () => {
    assert.equal((await change(manager, 'rename', { name: 'Unauthorized' })).status, 403);
    f.ok(await change(owner, 'role', { employeeId: 10401, role: 'Manager' }));
    const version = f.ok(await detail(owner)).version;
    f.ok(await change(manager, 'rename', { name: 'Safety inspection team' }));
    assert.equal((await change(owner, 'rename', { name: 'Stale' }, version)).status, 409);
    assert.equal((await change(manager, 'add', { employeeId: 10403 })).status, 400);
    f.ok(await change(manager, 'add', { employeeId: 10403, shareHistoryConfirmed: true }));
    assert.equal(
      (await change(manager, 'role', { employeeId: 10403, role: 'Manager' })).status,
      403,
    );
    assert.equal((await change(manager, 'remove', { employeeId: 10402 })).status, 403);
    assert.equal((await change(owner, 'leave')).status, 409);
    const fresh = f.ok(await detail(owner)).version;
    const results = await Promise.all([
      change(manager, 'rename', { name: 'Reviewed name' }, fresh),
      change(owner, 'rename', { name: 'Concurrent name' }, fresh),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    f.ok(await change(manager, 'remove', { employeeId: 10403 }));
    assert.equal((await detail(other)).status, 404);
    assert.equal(
      context
        .sql(
          `SELECT count(*) FROM "FacilityChatGroupMember" WHERE "ChannelId"=${g.id} AND "EmployeeId"=10403 AND NOT "Active"`,
        )
        .trim(),
      '1',
    );
    f.ok(await change(owner, 'add', { employeeId: 10403, shareHistoryConfirmed: true }));
    assert.equal(f.ok(await detail(other)).role, 'Member');
  });
  test('chat groups: messages, documents, notices, activity and report content respect removal immediately', async () => {
    const file = f.ok(
      await uploadDocument(context.getApiUrl(), owner, g.id, pdf(), 'Group inspection.pdf'),
    );
    const m = f.ok(
      await f.send(owner, g.id, 'Private inspection details', { attachmentIds: [file.id] }),
    );
    assert.ok(
      f.ok(await other.request('facility-chat/notifications')).channels.find((c) => c.id === g.id)
        .unread > 0,
    );
    const download = () =>
      isolatedFetch(context.getApiUrl() + '/api/facility-chat/documents/' + file.id, {
        headers: other.headers(),
      });
    assert.equal((await download()).status, 200);
    f.ok(
      await other.request('facility-chat/messages/' + m.id + '/report', {
        reason: 'Needs a review',
      }),
    );
    // Remove the source moderator from the group: source reports must not expose group content.
    f.ok(await change(owner, 'remove', { employeeId: 10401 }));
    assert.ok(
      f
        .ok(await manager.request('facility-chat/channels/' + f.teamChannel.id + '/moderation'))
        .reports.every((r) => r.messageId !== m.id),
    );
    assert.equal((await f.messages(owner, g.id)).messages[0].id, m.id);
    const hub = await connectRoom(context.getApiUrl(), other, { hubPath: '/facilityChatHub' }),
      frames = [];
    hub.connection.on('AccessChanged', () => frames.push(true));
    try {
      await hub.connection.invoke('ViewChannel', g.id);
      await hub.connection.invoke('SetTyping', g.id, true);
      const before = frames.length;
      f.ok(await change(owner, 'remove', { employeeId: 10403 }));
      await eventually(
        () => frames.length > before,
        'Membership removal triggers realtime refresh',
      );
      await assert.rejects(() => hub.connection.invoke('ViewChannel', g.id), /unavailable/);
      assert.equal(
        (await other.request('facility-chat/channels/' + g.id + '/messages')).status,
        404,
      );
      assert.equal((await f.send(other, g.id, 'Removed')).status, 404);
      assert.equal((await download()).status, 404);
      assert.ok(
        !f
          .ok(await other.request('facility-chat/notifications'))
          .channels.some((c) => c.id === g.id),
      );
    } finally {
      await hub.stop();
    }
    f.ok(await change(owner, 'add', { employeeId: 10401, shareHistoryConfirmed: true }));
    assert.ok(
      f
        .ok(await manager.request('facility-chat/channels/' + g.id + '/messages'))
        .messages.some((x) => x.id === m.id),
      'New/re-added members can read history after explicit confirmation',
    );
  });
  test('chat groups: transfer has one owner, members can leave, archive blocks history and restore retains it', async () => {
    const version = f.ok(await detail(owner)).version;
    const results = await Promise.all([
      change(owner, 'transfer', { employeeId: 10401 }, version),
      change(owner, 'transfer', { employeeId: 10401 }, version),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      context
        .sql(
          `SELECT count(*) FROM "FacilityChatGroupMember" WHERE "ChannelId"=${g.id} AND "Role"='Owner' AND "Active"`,
        )
        .trim(),
      '1',
    );
    assert.equal(f.ok(await detail(manager)).role, 'Owner');
    assert.equal(f.ok(await detail(owner)).role, 'Manager');
    f.ok(await change(owner, 'leave'));
    assert.equal((await detail(owner)).status, 404);
    f.ok(await change(manager, 'archive'));
    assert.equal(
      (await manager.request('facility-chat/channels/' + g.id + '/messages')).status,
      404,
    );
    assert.equal((await f.send(manager, g.id, 'Archived')).status, 404);
    assert.equal(
      f.ok(await manager.request('facility-chat/groups')).find((c) => c.id === g.id).active,
      false,
    );
    assert.equal((await change(manager, 'rename', { name: 'Archived edit' })).status, 409);
    f.ok(await change(manager, 'restore'));
    assert.equal(f.ok(await detail(manager)).active, true);
    assert.ok((await f.messages(manager, g.id)).messages.length > 0);
    f.ok(await change(manager, 'add', {employeeId:10402, shareHistoryConfirmed:true}));
    const beforeFailure=f.ok(await detail(manager));
    context.sql(`ALTER TABLE "FacilityAudit" ADD CONSTRAINT "test_group_audit_failure" CHECK ("Action" <> 'ChatGroupChanged') NOT VALID`);
    try {
      assert.equal((await change(manager, 'transfer', {employeeId:10402})).status,400);
      const afterFailure=f.ok(await detail(manager));
      assert.equal(afterFailure.version,beforeFailure.version);
      assert.deepEqual(afterFailure.members,beforeFailure.members,'Failed audit must roll back both sides of ownership transfer');
    } finally { context.sql('ALTER TABLE "FacilityAudit" DROP CONSTRAINT "test_group_audit_failure"'); }
  });
  test('chat groups: source restrictions, account removal and facility revocation override group ownership', async () => {
    const restriction = f.ok(
      await context.request('facility-chat/restrictions', {
        employeeId: 10401,
        channelId: f.teamChannel.id,
        kind: 'ReadOnly',
        reason: 'Temporary source restriction',
      }),
    );
    assert.equal(f.ok(await detail(manager)).canManage, false);
    assert.equal((await change(manager, 'rename', { name: 'Denied' })).status, 403);
    assert.equal((await f.send(manager, g.id, 'Read only')).status, 403);
    f.ok(
      await context.request('facility-chat/restrictions/' + restriction.id + '/remove', {
        version: restriction.version,
        reason: 'Review complete',
      }),
    );
    context.sql('UPDATE "AppAccount" SET "Enabled"=false WHERE "EmployeeId"=10401');
    assert.ok([401, 403].includes((await detail(manager)).status));
    context.sql('UPDATE "AppAccount" SET "Enabled"=true WHERE "EmployeeId"=10401');
    manager.reset();
    f.ok(await manager.request('auth/session'));
    f.ok(await manager.request('auth/login', { username: 'facility-10401', password: f.password }));
    const current = (await f.page()).facilities.find((x) => x.id === f.team.id);
    f.ok(
      await context.request(
        'facilities/' + f.team.id + '/status',
        { ...current, active: false, structureVersion: (await f.page()).structureVersion },
        'POST',
      ),
    );
    assert.equal((await detail(manager)).status, 404);
  });
}
