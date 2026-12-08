import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { facilityFixture } from './facility-fixture.mjs';
import { isolatedFetch } from './auth-client.mjs';
export async function chatFixture(context, base = 9300) {
  const f = await facilityFixture(context, base),
    { ok, request, users } = f;
  for (const [i, node] of [
    [1, f.team],
    [2, f.team],
    [3, f.other],
  ])
    await f.assign(base + i, node.id);
  const member = await f.role('Colleagues', [
    'read',
    'send',
    'reply',
    'upload',
    'mention',
    'react',
    'editOwn',
    'deleteOwn',
    'acknowledge',
    'directMessage',
  ]);
  const reader = await f.role('Announcement readers', ['read', 'acknowledge']);
  const manager = await f.role(
    'Chat manager',
    [
      'read',
      'send',
      'reply',
      'upload',
      'mention',
      'mentionAll',
      'react',
      'editOwn',
      'deleteOwn',
      'pin',
      'moderate',
      'restrict',
      'publish',
      'acknowledge',
      'directMessage',
    ],
    80,
  );
  const grant = async (employeeId, facilityId, roleId, includeDescendants = false) =>
    ok(await request('facilities/grants', { employeeId, facilityId, roleId, includeDescendants }));
  await grant(base + 1, f.site.id, manager.id, true);
  const channel = async (
    name,
    facilityId,
    memberRoleId,
    kind = 'Discussion',
    includeDescendants = false,
  ) =>
    ok(
      await request('facility-chat/channels', {
        name,
        facilityId,
        memberRoleId,
        kind,
        includeDescendants,
      }),
    );
  const team = await channel('Packaging chat', f.team.id, member.id),
    other = await channel('Maintenance chat', f.other.id, member.id),
    news = await channel('Site announcements', f.site.id, reader.id, 'Announcements', true);
  const send = async (client, id, body, extra = {}) =>
    client.request('facility-chat/channels/' + id + '/messages', {
      clientId: randomUUID(),
      body,
      ...extra,
    });
  const messages = async (client, id, query = '') =>
    ok(await client.request('facility-chat/channels/' + id + '/messages' + query));
  return {
    ...f,
    member,
    reader,
    manager,
    grant,
    channel,
    teamChannel: team,
    otherChannel: other,
    news,
    send,
    messages,
  };
}
export function registerFacilityChatTests(context) {
  const { request, sql, getApiUrl } = context;
  let f, m, dm, restriction;
  test('facility chat: scoped role inheritance and admin configuration do not expose unrelated channels', async () => {
    f = await chatFixture(context);
    const { ok, users, teamChannel: t, otherChannel: o, news } = f;
    assert.equal(ok(await users[1].request('facility-chat/channels')).channels.length, 2);
    assert.equal(ok(await users[0].request('facility-chat/channels')).channels.length, 3);
    assert.equal(
      (await users[1].request('facility-chat/channels/' + o.id + '/messages')).status,
      404,
    );
    assert.equal((await request('facility-chat/channels/' + t.id + '/messages')).status, 404);
    assert.equal((await users[1].request('facility-chat/admin')).status, 403);
    assert.equal((await f.send(users[1], news.id, 'Unapproved broadcast')).status, 403);
  });
  test('facility chat: messages persist, retry is idempotent, mentions and replies remain inside the audience', async () => {
    const { users, ok, teamChannel: t } = f;
    const body = { clientId: randomUUID(), body: 'Check the new guard', mentionIds: [9302] };
    m = ok(await users[0].request('facility-chat/channels/' + t.id + '/messages', body));
    assert.equal(
      ok(await users[0].request('facility-chat/channels/' + t.id + '/messages', body)).id,
      m.id,
    );
    assert.equal(
      (await f.send(users[1], t.id, 'Wrong mention', { mentionIds: [9303] })).status,
      400,
    );
    const reply = ok(await f.send(users[1], t.id, 'Checked', { replyToId: m.id }));
    assert.equal(
      (await f.send(users[0], f.otherChannel.id, 'Wrong reply', { replyToId: m.id })).status,
      400,
    );
    assert.equal((await f.send(users[0], t.id, 'Nested', { replyToId: reply.id })).status, 400);
    assert.equal((await f.messages(users[1], t.id)).messages.length, 2);
    assert.ok(
      ok(await users[1].request('facility-chat/notices')).some(
        (n) => n.kind === 'Mention' && n.messageId === m.id,
      ),
    );
    assert.equal((await f.messages(users[1], t.id, '?q=guard')).messages.length, 1);
  });
  test('facility chat: edits, reaction idempotency, pins and deletion preserve audit history', async () => {
    const { ok, users, teamChannel: t } = f;
    ok(
      await users[0].request(
        'facility-chat/messages/' + m.id,
        { version: m.version, body: 'Check guard today' },
        'PUT',
      ),
    );
    assert.equal(
      (
        await users[0].request(
          'facility-chat/messages/' + m.id,
          { version: m.version, body: 'Stale' },
          'PUT',
        )
      ).status,
      409,
    );
    m = (await f.messages(users[0], t.id)).messages.find((x) => x.id === m.id);
    ok(
      await users[0].request('facility-chat/messages/' + m.id + '/pin', {
        version: m.version,
        active: true,
      }),
    );
    for (let i = 0; i < 2; i++)
      ok(
        await users[1].request('facility-chat/messages/' + m.id + '/reaction', {
          emoji: '👍',
          active: true,
        }),
      );
    m = (await f.messages(users[0], t.id)).messages.find((x) => x.id === m.id);
    assert.equal(m.reactions[0].count, 1);
    assert.equal(
      (
        await users[1].request('facility-chat/messages/' + m.id + '/pin', {
          version: m.version,
          active: false,
        })
      ).status,
      403,
    );
    assert.equal(
      ok(await users[0].request('facility-chat/messages/' + m.id + '/history'))[0].oldBody,
      'Check the new guard',
    );
    assert.equal(
      (await users[1].request('facility-chat/messages/' + m.id + '/history')).status,
      403,
    );
  });
  test('facility chat: broadcast audience must be reviewed and acknowledgements are explicit', async () => {
    const { ok, users, news } = f;
    assert.equal((await f.send(users[0], news.id, 'Safety notice')).status, 409);
    let audience = ok(await users[0].request('facility-chat/channels/' + news.id + '/audience'));
    assert.equal(audience.count, 3);
    const notice = ok(
      await f.send(users[0], news.id, 'Wear eye protection', {
        audienceToken: audience.token,
        requiresAcknowledgement: true,
      }),
    );
    assert.equal(notice.acknowledgementTotal, 2);
    ok(
      await users[1].request('facility-chat/channels/' + news.id + '/read', { through: notice.id }),
    );
    assert.equal((await f.messages(users[1], news.id)).messages[0].acknowledged, false);
    for (let i = 0; i < 2; i++)
      ok(await users[1].request('facility-chat/messages/' + notice.id + '/acknowledge', {}));
    assert.equal((await f.messages(users[0], news.id)).messages[0].acknowledgementCount, 1);
    assert.equal(
      (
        await users[0].request(
          'facility-chat/messages/' + notice.id,
          { body: 'Changed acknowledgement', version: notice.version },
          'PUT',
        )
      ).status,
      409,
    );
    const p = await f.page(),
      a = p.assignments.find((a) => a.employeeId === 9303);
    ok(await request('facilities/assignments/' + a.id + '/remove', { version: a.version }));
    assert.equal(
      (await f.send(users[0], news.id, 'Stale audience', { audienceToken: audience.token })).status,
      409,
    );
    await f.assign(9303, f.other.id);
  });
  test('facility chat: private conversations, reporting and moderation respect boundaries', async () => {
    const { ok, users, teamChannel: t } = f;
    dm = ok(
      await users[1].request('facility-chat/channels/' + t.id + '/direct', { employeeId: 9301 }),
    );
    assert.equal(
      ok(await users[0].request('facility-chat/channels/' + t.id + '/direct', { employeeId: 9302 }))
        .id,
      dm.id,
    );
    const privateMessage = ok(await f.send(users[1], dm.id, 'Private test report'));
    assert.equal(
      (await users[2].request('facility-chat/channels/' + dm.id + '/messages')).status,
      404,
    );
    assert.equal((await request('facility-chat/channels/' + dm.id + '/messages')).status, 404);
    const report = ok(
      await users[0].request('facility-chat/messages/' + privateMessage.id + '/report', {
        reason: 'Please review this test',
      }),
    );
    const queue = ok(await users[0].request('facility-chat/channels/' + t.id + '/moderation'));
    assert.equal(queue.reports[0].snapshotBody, privateMessage.body);
    ok(
      await users[0].request('facility-chat/reports/' + report.id + '/resolve', {
        version: report.version,
        reason: 'Removed for test moderation',
        removeMessage: true,
      }),
    );
    assert.equal((await f.messages(users[1], dm.id)).messages[0].body, '');
  });
  test('facility chat: explicit restrictions override inherited grants and source DM rights', async () => {
    const { ok, users, teamChannel: t } = f;
    assert.equal(
      (
        await users[1].request('facility-chat/restrictions', {
          employeeId: 9301,
          channelId: t.id,
          kind: 'Suspended',
          reason: 'Cannot escalate',
        })
      ).status,
      403,
    );
    restriction = ok(
      await users[0].request('facility-chat/restrictions', {
        employeeId: 9302,
        channelId: t.id,
        kind: 'ReadOnly',
        reason: 'Read-only test',
      }),
    );
    const moderation=ok(await users[0].request('facility-chat/channels/'+t.id+'/moderation'));
    assert.equal(moderation.restrictions.find(r=>r.id===restriction.id).employeeName,'Daniel Facility');
    assert.equal((await f.send(users[1], t.id, 'Blocked')).status, 403);
    assert.equal((await f.send(users[1], dm.id, 'Blocked private')).status, 403);
    assert.ok((await f.messages(users[1], t.id)).messages.length);
    ok(
      await users[0].request('facility-chat/restrictions/' + restriction.id + '/remove', {
        version: restriction.version,
        reason: 'Test complete',
      }),
    );
    restriction = ok(
      await request('facility-chat/restrictions', {
        employeeId: 9302,
        facilityId: f.site.id,
        kind: 'Suspended',
        reason: 'Scope suspension',
      }),
    );
    assert.equal(
      (await users[1].request('facility-chat/channels/' + t.id + '/messages')).status,
      404,
    );
    assert.equal(
      (await users[1].request('facility-chat/channels/' + dm.id + '/messages')).status,
      404,
    );
    assert.equal(ok(await users[1].request('facility-chat/notices')).length, 0);
    ok(
      await request('facility-chat/restrictions/' + restriction.id + '/remove', {
        version: restriction.version,
        reason: 'Test complete',
      }),
    );
  });
  test('facility chat: images are decoded, stored privately, and cannot escape channel authorization', async () => {
    const { ok, users, teamChannel: t } = f;
    const upload = async (client, data, name = 'test.png') => {
      const boundary = 'chat-image-test';
      const body = Buffer.concat([
        Buffer.from(
          '--' +
            boundary +
            '\r\nContent-Disposition: form-data; name="file"; filename="' +
            name +
            '"\r\nContent-Type: image/png\r\n\r\n',
        ),
        data,
        Buffer.from('\r\n--' + boundary + '--\r\n'),
      ]);
      const r = await isolatedFetch(
        getApiUrl() + '/api/facility-chat/channels/' + t.id + '/images',
        {
          method: 'POST',
          headers: {
            ...client.headers(),
            'Content-Type': 'multipart/form-data; boundary=' + boundary,
            'Content-Length': String(body.length),
          },
          body,
        },
      );
      return { status: r.status, body: await r.json() };
    };
    assert.equal(
      (await upload(users[1], Buffer.from('<svg onload="alert(1)"></svg>'))).status,
      400,
    );
    const file = ok(
      await upload(
        users[1],
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQqQj4DwADXAHc+QVhsgAAAABJRU5ErkJggg==',
          'base64',
        ),
      ),
    );
    const get = (client) =>
      isolatedFetch(getApiUrl() + '/api/facility-chat/images/' + file.id, {
        headers: client.headers(),
      });
    assert.equal((await get(users[0])).status, 404);
    const message = ok(await f.send(users[1], t.id, '', { attachmentIds: [file.id] }));
    const r = await get(users[0]);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/webp');
    assert.equal((await get(users[2])).status, 404);
    assert.equal(
      (await f.send(users[0], f.otherChannel.id, 'Steal image', { attachmentIds: [file.id] }))
        .status,
      400,
    );
    ok(
      await users[1].request('facility-chat/messages/' + message.id + '/remove', {
        version: message.version,
        reason: 'Remove image',
      }),
    );
    assert.equal((await get(users[1])).status, 404);
  });
  test('facility chat: archive and grant revocation change access immediately; unread markers are monotonic', async () => {
    const { ok, users, teamChannel: t } = f;
    const latest = (await f.messages(users[1], t.id)).messages.at(-1);
    ok(await users[1].request('facility-chat/channels/' + t.id + '/read', { through: latest.id }));
    ok(await users[1].request('facility-chat/channels/' + t.id + '/read', { through: m.id }));
    assert.equal(
      ok(await users[1].request('facility-chat/channels')).channels.find((c) => c.id === t.id)
        .unread,
      0,
    );
    const p = await f.page(),
      grant = p.grants.find((g) => g.employeeId === 9301);
    ok(await request('facilities/grants/' + grant.id + '/revoke', { version: grant.version }));
    assert.equal(
      (await users[0].request('facility-chat/channels/' + f.otherChannel.id + '/messages')).status,
      404,
    );
    const impact = ok(await request('facilities/' + f.site.id + '/impact'));
    const site = (await f.page()).facilities.find((x) => x.id === f.site.id);
    ok(
      await request('facilities/' + site.id + '/status', {
        version: site.version,
        structureVersion: impact.structureVersion,
        active: false,
      }),
    );
    assert.equal(ok(await users[1].request('facility-chat/channels')).channels.length, 0);
  });
}
