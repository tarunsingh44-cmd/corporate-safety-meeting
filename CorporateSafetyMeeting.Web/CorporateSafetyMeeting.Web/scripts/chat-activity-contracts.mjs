import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatFixture } from './facility-chat-contracts.mjs';
import { connectRoom, eventually } from './room-client.mjs';
export function registerChatActivityTests(context) {
  let f;
  const withHubs = async (fn) => {
    const hubs = [];
    const open = async (user) => {
      const r = await connectRoom(context.getApiUrl(), user, { hubPath: '/facilityChatHub' }),
        frames = [];
      r.connection.on('ActivityChanged', (frame) => frames.push(frame));
      const h = {
        ...r,
        frames,
        view: (id) => r.connection.invoke('ViewChannel', id),
        type: (id, active) => r.connection.invoke('SetTyping', id, active),
        latest: () => frames.at(-1),
      };
      hubs.push(h);
      return h;
    };
    try {
      await fn(open);
    } finally {
      await Promise.all(hubs.map((h) => h.stop()));
    }
  };
  test('chat activity: only current authorized channel viewers receive activity, with no identity supplied by clients', async () => {
    f = await chatFixture(context, 9800);
    await withHubs(async (open) => {
      const a = await open(f.users[0]),
        b = await open(f.users[1]),
        outsider = await open(f.users[2]);
      await outsider.view(f.otherChannel.id);
      await a.view(f.teamChannel.id);
      await b.view(f.teamChannel.id);
      await eventually(
        () => b.latest()?.viewerCount === 2,
        'Two permitted viewers should be visible',
      );
      assert.deepEqual(
        b.latest().people.map((p) => p.employeeId),
        [9801, 9802],
      );
      await assert.rejects(() => outsider.view(f.teamChannel.id), /unavailable/);
      assert.ok(outsider.frames.every((x) => x.channelId !== f.teamChannel.id));
      await assert.rejects(() => outsider.type(f.teamChannel.id, true), /Open this chat/);
      await a.view(null);
      await eventually(() => b.latest()?.viewerCount === 1, 'Explicit leave removes presence');
      assert.ok(a.frames.every((x) => !JSON.stringify(x).includes('password')));
      const admin = await open({ headers: context.adminHeaders });
      await assert.rejects(() => admin.view(f.teamChannel.id), /unavailable/);
    });
  });
  test('chat activity: tabs count once, typing expires, and leaving one tab preserves another', async () => {
    await withHubs(async (open) => {
      const a = await open(f.users[0]),
        tab = await open(f.users[0]),
        b = await open(f.users[1]),
        id = f.teamChannel.id;
      await a.view(id);
      await tab.view(id);
      await b.view(id);
      await eventually(() => b.latest()?.viewerCount === 2, 'Tabs must not inflate viewer counts');
      await a.type(id, true);
      await eventually(
        () => b.latest()?.people.some((p) => p.employeeId === 9801 && p.typingForMilliseconds > 0),
        'Typing reaches the other member',
      );
      await tab.type(id, false);
      assert.ok(
        b.latest().people.some((p) => p.employeeId === 9801 && p.typingForMilliseconds > 0),
      );
      await eventually(
        () => b.latest()?.people.every((p) => p.typingForMilliseconds === 0),
        'Typing expires without another input',
        10000,
      );
      await a.type(id, true);
      await a.stop();
      await eventually(
        () =>
          b.latest()?.people.some((p) => p.employeeId === 9801 && p.typingForMilliseconds === 0),
        'Closing typing tab clears typing but keeps the other tab',
      );
      assert.equal(b.latest().viewerCount, 2);
      await tab.stop();
      await eventually(() => b.latest()?.viewerCount === 1, 'Final tab removes viewer');
    });
  });
  test('chat activity: read-only, suspension and direct-message source rights are rechecked for active viewers', async () => {
    await withHubs(async (open) => {
      const dm = f.ok(
        await f.users[0].request('facility-chat/channels/' + f.teamChannel.id + '/direct', {
          employeeId: 9802,
        }),
      );
      const a = await open(f.users[0]),
        b = await open(f.users[1]),
        outsider = await open(f.users[2]);
      await assert.rejects(() => outsider.view(dm.id), /unavailable/);
      await a.view(dm.id);
      await b.view(dm.id);
      await eventually(() => a.latest()?.viewerCount === 2, 'Direct viewers');
      await b.type(dm.id, true);
      await eventually(
        () => a.latest()?.people.some((p) => p.employeeId === 9802 && p.typingForMilliseconds > 0),
        'Direct typing',
      );
      const readOnly = f.ok(
        await context.request('facility-chat/restrictions', {
          employeeId: 9802,
          channelId: f.teamChannel.id,
          kind: 'ReadOnly',
          reason: 'Activity read-only check',
        }),
      );
      await eventually(
        () => a.latest()?.people.every((p) => p.typingForMilliseconds === 0),
        'Read-only removes typing',
      );
      assert.equal(a.latest().viewerCount, 2);
      await assert.rejects(() => b.type(dm.id, true), /role/);
      f.ok(
        await context.request('facility-chat/restrictions/' + readOnly.id + '/remove', {
          version: readOnly.version,
          reason: 'Read-only verification complete',
        }),
      );
      const suspended = f.ok(
        await context.request('facility-chat/restrictions', {
          employeeId: 9802,
          channelId: f.teamChannel.id,
          kind: 'Suspended',
          reason: 'Activity suspension check',
        }),
      );
      await eventually(
        () => a.latest()?.available === false && b.latest()?.available === false,
        'Both private channel leases are invalid when either person loses source rights',
      );
      await assert.rejects(() => b.view(dm.id), /unavailable/);
      assert.ok(outsider.frames.every((p) => p.channelId !== dm.id));
      f.ok(
        await context.request('facility-chat/restrictions/' + suspended.id + '/remove', {
          version: suspended.version,
          reason: 'Suspension verification complete',
        }),
      );
    });
  });
  test('chat activity: heartbeat expiry, logout and announcements do not create durable messages or attendance', async () => {
    const baseline = context.sql(
      'SELECT json_build_array((SELECT count(*) FROM "FacilityChatMessage"),(SELECT count(*) FROM "MeetingAttendance"),(SELECT count(*) FROM "FacilityChatNotice"))',
    );
    await withHubs(async (open) => {
      const a = await open(f.users[0]),
        b = await open(f.users[1]),
        id = f.news.id;
      await a.view(id);
      await b.view(id);
      await assert.rejects(() => b.type(id, true), /role/);
      await a.type(id, true);
      await eventually(() => b.latest()?.viewerCount === 2, 'Announcement presence');
      const pulse = setInterval(() => void b.view(id).catch(() => {}), 10000);
      try {
        await eventually(
          () => b.latest()?.viewerCount === 1,
          'Missing heartbeat expires a connected viewer',
          40000,
        );
        await a.view(id);
        await eventually(() => b.latest()?.viewerCount === 2, 'Fresh heartbeat restores presence');
        f.ok(await f.users[0].request('auth/logout', {}));
        await eventually(() => b.latest()?.viewerCount === 1, 'Logout revokes live presence');
      } finally {
        clearInterval(pulse);
      }
    });
    assert.equal(
      context.sql(
        'SELECT json_build_array((SELECT count(*) FROM "FacilityChatMessage"),(SELECT count(*) FROM "MeetingAttendance"),(SELECT count(*) FROM "FacilityChatNotice"))',
      ),
      baseline,
    );
  });
}
