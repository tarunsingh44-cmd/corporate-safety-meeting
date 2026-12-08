import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatFixture } from './facility-chat-contracts.mjs';
export function registerChatNotificationTests(context) {
  let f, reader, sender, channel, mention, plain, dm, reply, news;
  const summary = async (client, after) =>
    f.ok(
      await client.request(
        'facility-chat/notifications' + (after === undefined ? '' : '?after=' + after),
      ),
    );
  const preference = async (client, id, mode, version = 0) =>
    client.request(
      'facility-chat/channels/' + id + '/notification-preference',
      { mode, version },
      'PUT',
    );
  test('chat notifications: quiet baseline, authorized scope, defaults and no message content', async () => {
    f = await chatFixture(context, 9900);
    [sender, reader] = f.users;
    channel = f.teamChannel.id;
    plain = f.ok(await f.send(sender, channel, 'Ordinary message'));
    mention = f.ok(
      await f.send(sender, channel, 'Mention body remains private', { mentionIds: [9902] }),
    );
    const result = await summary(reader);
    assert.equal(result.unread, 1);
    assert.deepEqual(result.items, []);
    const updates = await summary(reader, 0);
    assert.deepEqual(
      updates.items.map((x) => x.messageId),
      [mention.id],
    );
    assert.ok(!JSON.stringify(updates).includes('body'));
    assert.ok(!JSON.stringify(updates).includes('Mention body'));
    assert.equal((await summary(f.users[2])).unread, 0);
    assert.equal((await summary(sender)).unread, 0);
    assert.deepEqual((await summary({ request: context.request })).channels, []);
    assert.equal((await reader.request('facility-chat/notifications?after=-1')).status, 400);
    assert.equal((await preference(f.users[2], channel, 'All')).status, 404);
  });
  test('chat notifications: per-user versioned preferences, mute preserves unread and notices', async () => {
    f.ok(await preference(reader, channel, 'All'));
    let result = await summary(reader);
    assert.equal(result.unread, 2);
    assert.equal(result.channels.find((c) => c.id === channel).version, 1);
    assert.equal((await preference(reader, channel, 'Muted', 0)).status, 409);
    assert.equal((await preference(reader, channel, 'Invalid', 1)).status, 400);
    f.ok(await preference(reader, channel, 'Muted', 1));
    assert.equal((await summary(reader, 0)).unread, 0);
    assert.deepEqual((await summary(reader, 0)).items, []);
    assert.equal(
      f.ok(await reader.request('facility-chat/channels')).channels.find((c) => c.id === channel)
        .unread,
      2,
    );
    assert.equal(f.ok(await reader.request('facility-chat/notices')).length, 1);
    assert.equal((await summary(sender)).channels.find((c) => c.id === channel).mode, 'Mentions');
    f.ok(await preference(reader, channel, 'Mentions', 2));
  });
  test('chat notifications: replies, private messages and broadcasts qualify, read markers clear badge', async () => {
    const original = f.ok(await f.send(reader, channel, 'Question'));
    reply = f.ok(await f.send(sender, channel, 'Reply', { replyToId: original.id }));
    dm = f.ok(
      await reader.request('facility-chat/channels/' + channel + '/direct', { employeeId: 9901 }),
    );
    f.ok(await f.send(sender, dm.id, 'Private message'));
    const audience = f.ok(
      await sender.request('facility-chat/channels/' + f.news.id + '/audience'),
    );
    news = f.ok(
      await f.send(sender, f.news.id, 'Announcement', {
        requiresAcknowledgement: true,
        audienceToken: audience.token,
      }),
    );
    assert.equal((await summary(reader)).unread, 4);
    f.ok(
      await reader.request('facility-chat/channels/' + channel + '/read', { through: reply.id }),
    );
    assert.equal((await summary(reader)).unread, 2);
    f.ok(
      await reader.request('facility-chat/channels/' + f.news.id + '/read', { through: news.id }),
    );
    assert.equal((await summary(reader)).unread, 1);
    assert.equal(
      f.ok(await reader.request('facility-chat/notices')).find((n) => n.messageId === news.id)
        .acknowledgedOn,
      null,
    );
    f.ok(await preference(reader, dm.id, 'Muted'));
    assert.equal((await summary(reader)).unread, 0);
  });
  test('chat notifications: deletion, suspension and archived channels remove alerts immediately', async () => {
    const message = f.ok(await f.send(sender, channel, 'To remove', { mentionIds: [9902] }));
    assert.equal((await summary(reader)).unread, 1);
    f.ok(
      await sender.request('facility-chat/messages/' + message.id + '/remove', {
        version: message.version,
        reason: 'Contract cleanup',
      }),
    );
    assert.equal((await summary(reader)).unread, 0);
    f.ok(await f.send(sender, channel, 'Hidden by suspension', { mentionIds: [9902] }));
    const restriction = f.ok(
      await sender.request('facility-chat/restrictions', {
        employeeId: 9902,
        channelId: channel,
        kind: 'Suspended',
        reason: 'Test suspension',
      }),
    );
    const result = await summary(reader, 0);
    assert.equal(result.unread, 0);
    assert.ok(!result.channels.some((c) => c.id === channel || c.id === dm.id));
    assert.equal((await preference(reader, channel, 'All', 3)).status, 404);
    f.ok(
      await sender.request('facility-chat/restrictions/' + restriction.id + '/remove', {
        version: restriction.version,
        reason: 'Restore access',
      }),
    );
    assert.equal((await summary(reader)).unread, 1);
    f.ok(
      await context.request(
        'facility-chat/channels/' + channel,
        { ...f.teamChannel, active: false },
        'PUT',
      ),
    );
    assert.equal((await summary(reader)).unread, 0);
  });
}
