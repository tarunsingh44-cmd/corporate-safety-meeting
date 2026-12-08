import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { verifyWebRtcProxy } from './verify-webrtc-proxy.mjs';
import { mediaBrowser } from './media-browser.mjs';
import { chatFixture } from './facility-chat-contracts.mjs';
export async function verifyChatNotifications(context) {
  return verifyWebRtcProxy(context, async (c) => {
    const f = await chatFixture(c, 10000),
      b = await mediaBrowser(c.apiUrl, 'chat-alerts', c.browserOptions);
    const sender = f.users[0],
      reader = f.users[1],
      id = f.teamChannel.id;
    const channel = async () => {
      await b.evaluate(
        "Array.from(document.querySelectorAll('.channel-button')).find(b=>b.textContent.includes('Packaging chat')).click()",
      );
      await b.waitFor("!!document.querySelector('#chat-body')");
    };
    const mode = async (value) => {
      await b.evaluate("document.querySelector('.alert-settings').open=true");
      await b.waitFor("!!document.querySelector('#chat-alert-mode')");
      await b.evaluate(
        "(()=>{const s=document.querySelector('#chat-alert-mode');s.value=" +
          JSON.stringify(value) +
          ";s.dispatchEvent(new Event('change',{bubbles:true}));})()",
      );
      await b.waitFor(
        "document.querySelector('.alert-settings').textContent.includes('Notification preferences saved')",
      );
      await b.waitFor(
        "document.querySelector('#chat-alert-mode').value===" + JSON.stringify(value),
      );
    };
    try {
      await b.send('Page.navigate', { url: b.appUrl + 'dashboard' });
      await b.input('username', 'facility-10002');
      await b.input('password', f.password);
      await b.click('Sign in');
      await b.waitFor(
        "!!document.querySelector('app-chat-alert-host') && performance.getEntriesByType('resource').some(e=>e.name.includes('/facility-chat/notifications'))",
      );
      assert.equal(await b.evaluate("document.querySelectorAll('.chat-alert').length"), 0);
      assert.equal(await b.evaluate("document.querySelectorAll('.chat-unread-badge').length"), 0);
      f.ok(await f.send(sender, id, 'A mention from Packaging', { mentionIds: [10002] }));
      await b.waitFor(
        "document.querySelector('.chat-unread-badge')?.textContent==='1' && !!document.querySelector('.chat-alert')",
        20000,
      );
      await b.screenshot('chat-notification-desktop.png');
      await b.evaluate("document.querySelector('.open-alert').click()");
      await b.waitFor(
        "document.querySelector('.conversation-header h2')?.textContent.includes('Packaging chat')",
      );
      await b.waitFor(
        "document.querySelector('#chat-messages').textContent.includes('A mention from Packaging')",
      );
      await mode('Muted');
      await b.evaluate('document.querySelector(\'a[href$="/dashboard"]\').click()');
      await b.waitFor("!document.querySelector('.channel-list')");
      f.ok(await f.send(sender, id, 'Another muted mention', { mentionIds: [10002] }));
      await b.waitFor(
        "performance.getEntriesByType('resource').filter(e=>e.name.includes('/facility-chat/notifications')).length>=4",
        25000,
      );
      assert.equal(
        await b.evaluate("document.querySelectorAll('.chat-unread-badge,.chat-alert').length"),
        0,
      );
      assert.equal(
        f.ok(await reader.request('facility-chat/channels')).channels.find((c) => c.id === id)
          .unread,
        2,
      );
      await b.evaluate('document.querySelector(\'a[href$="/chat"]\').click()');
      await b.waitFor("!!document.querySelector('.channel-button')");
      await channel();
      await b.waitFor(
        "!!document.querySelector('#chat-alert-mode') || !!document.querySelector('.alert-settings')",
      );
      await mode('All');
      await b.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await b.screenshot('chat-notification-settings-mobile.png');
      assert.equal(
        await b.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),
        true,
      );
      await b.send('Emulation.setDeviceMetricsOverride', {
        width: 1366,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await b.screenshot('chat-notification-settings-desktop.png');
      // Changing read state in another session updates the workspace badge.
      const messages = f.ok(
        await reader.request('facility-chat/channels/' + id + '/messages'),
      ).messages;
      f.ok(
        await reader.request('facility-chat/channels/' + id + '/read', {
          through: messages.at(-1).id,
        }),
      );
      await b.waitFor("!document.querySelector('.chat-unread-badge')", 20000);
      const restriction = f.ok(
        await sender.request('facility-chat/restrictions', {
          employeeId: 10002,
          channelId: id,
          kind: 'Suspended',
          reason: 'Browser permission test',
        }),
      );
      await b.waitFor("!document.querySelector('#chat-body')", 15000);
      assert.equal(
        await b.evaluate("document.querySelectorAll('.chat-alert,.chat-unread-badge').length"),
        0,
      );
      f.ok(
        await sender.request('facility-chat/restrictions/' + restriction.id + '/remove', {
          version: restriction.version,
          reason: 'Restore browser access',
        }),
      );
      await b.click('Sign out');
      await b.waitFor("!!document.querySelector('#username')");
      assert.equal(
        await b.evaluate(
          "document.querySelectorAll('app-chat-alert-host,.chat-alert,.chat-unread-badge').length",
        ),
        0,
      );
      assert.deepEqual(b.errors, []);
      console.log(
        'Workspace chat badge, quiet baseline, cross-screen alert, conversation link, mute preservation, persisted preferences, read updates, access loss, logout and mobile layout passed.',
      );
    } finally {
      await b.close();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  const child = spawn(
    process.execPath,
    [
      '--test',
      '--test-name-pattern=browser chat notifications workflow',
      'scripts/api-contracts.test.mjs',
    ],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        CSM_CHAT_NOTIFICATIONS_BROWSER: '1',
        CSM_PROXY_TEST: '1',
        CSM_PROXY_ORIGIN: 'http://localhost:' + port,
      },
    },
  );
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
}
