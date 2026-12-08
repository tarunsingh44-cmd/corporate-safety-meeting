import { CHAT_TEST_IMAGE } from './facility-fixture.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFile, mkdir } from 'node:fs/promises';
import { mediaBrowser } from './media-browser.mjs';
import { verifyWebRtcProxy } from './verify-webrtc-proxy.mjs';
import { chatFixture } from './facility-chat-contracts.mjs';
export async function verifyFacilityChat(context) {
  return verifyWebRtcProxy(context, async (c) => {
    const f = await chatFixture(c, 9400),
      browsers = [];
    const open = async (name) => {
      const b = await mediaBrowser(c.apiUrl, name, c.browserOptions);
      browsers.push(b);
      return b;
    };
    const login = async (b, user, password, path) => {
      await b.send('Page.navigate', { url: b.appUrl + path });
      await b.input('username', user);
      await b.input('password', password);
      await b.click('Sign in');
    };
    const channel = async (b, name) => {
      await b.waitFor(
        "Array.from(document.querySelectorAll('.channel-button')).some(b=>b.textContent.includes(" +
          JSON.stringify(name) +
          '))',
      );
      await b.evaluate(
        "Array.from(document.querySelectorAll('.channel-button')).find(b=>b.textContent.includes(" +
          JSON.stringify(name) +
          ')).click()',
      );
      await b.waitFor(
        "document.querySelector('.conversation-header h2')?.textContent.includes(" +
          JSON.stringify(name) +
          ')',
      );
    };
    const select = async (b, id, label) =>
      b.evaluate(
        '(()=>{const e=document.getElementById(' +
          JSON.stringify(id) +
          ');e.value=Array.from(e.options).find(o=>o.textContent.trim()===' +
          JSON.stringify(label) +
          ").value;e.dispatchEvent(new Event('change',{bubbles:true}));})()",
      );
    try {
      const admin = await open('facility-admin');
      await login(admin, c.credentials.username, c.credentials.password, 'facilities');
      await admin.click('Add facility type');
      await admin.input('f-name', 'Division');
      await admin.input('f-code', 'BROWSER-DIV');
      await admin.click('Save changes');
      await admin.waitFor("!document.querySelector('.editor')");
      await admin.click('Add facility');
      await admin.input('f-name', 'Learning division');
      await admin.input('f-code', 'BROWSER-DIVISION');
      await select(admin, 'f-type', 'Division');
      await admin.click('Save changes');
      await admin.waitFor(
        "!document.querySelector('.editor') && document.body.innerText.includes('Learning division')",
      );
      await admin.screenshot('facility-structure-desktop.png');
      await admin.click('Channels');
      await select(admin, 'preview-person', 'Daniel Facility');
      await select(admin, 'preview-channel', 'Packaging chat');
      await admin.click('Check access');
      await admin.waitFor(
        "document.querySelector('[role=status]')?.textContent.includes('Can read') || document.body.innerText.includes('Allowed by current member role')",
      );
      await admin.screenshot('facility-permissions-desktop.png');
      const manager = await open('facility-manager'),
        employee = await open('facility-employee');
      await login(manager, 'facility-9401', f.password, 'chat');
      await login(employee, 'facility-9402', f.password, 'chat');
      for (const b of [manager, employee]) {
        await channel(b, 'Packaging chat');
        await b.waitFor(
          "window.testSockets.some(s=>s.readyState===WebSocket.OPEN&&s.url.includes('facilityChatHub'))",
        );
      }
      await employee.waitFor(
        "document.querySelector('.chat-presence')?.textContent.includes('Mira Facility')",
        12000,
      );
      await manager.waitFor(
        "document.querySelector('.chat-presence')?.textContent.includes('Daniel Facility')",
        12000,
      );
      await employee.evaluate(
        "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Mentions & notices')).click()",
      );
      await manager.waitFor(
        "document.querySelector('.chat-presence')?.textContent.includes('Only you')",
        12000,
      );
      await employee.evaluate(
        "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Mentions & notices')).click()",
      );
      await manager.waitFor(
        "document.querySelector('.chat-presence')?.textContent.includes('Daniel Facility')",
        12000,
      );
      await manager.input('chat-body', 'Draft typing preview');
      await employee.waitFor(
        "document.querySelector('.chat-typing')?.textContent.includes('Mira Facility is typing')",
        12000,
      );
      await employee.screenshot('facility-chat-activity-desktop.png');
      await manager.input('chat-body', '');
      await employee.waitFor("!document.querySelector('.chat-typing')?.textContent.trim()", 12000);
      const text = 'Morning safety check: inspect the machine guard. <img src=x onerror=alert(1)>';
      await manager.input('chat-body', text);
      await manager.click('Send message');
      await employee.waitFor(
        "document.querySelector('#chat-messages')?.innerText.includes('Morning safety check')",
        12000,
      );
      assert.equal(
        await employee.evaluate("!!document.querySelector('#chat-messages img')"),
        false,
      );
      await manager.click('Edit');
      await manager.input(
        'chat-body',
        'Morning safety check: inspect the machine guard before starting.',
      );
      await manager.click('Save edit');
      await employee.waitFor(
        "document.querySelector('#chat-messages')?.innerText.includes('before starting.')",
        12000,
      );
      await employee.click('Reply');
      await employee.input('chat-body', 'Guard inspected. The team is ready.');
      await employee.click('Send message');
      await manager.waitFor(
        "document.querySelector('#chat-messages')?.innerText.includes('Guard inspected')",
        12000,
      );
      // Use the real file picker and multipart endpoint.
      const imagePath = resolve('.angular/cache/facility-browser-image.png');
      await mkdir(resolve('.angular/cache'), { recursive: true });
      await writeFile(imagePath, Buffer.from(CHAT_TEST_IMAGE, 'base64'));
      await employee.waitFor("!!document.querySelector('input[type=file]')");
      const doc = await employee.send('DOM.getDocument');
      const file = await employee.send('DOM.querySelector', {
        nodeId: doc.root.nodeId,
        selector: 'input[type=file]',
      });
      await employee.send('DOM.setFileInputFiles', { nodeId: file.nodeId, files: [imagePath] });
      await employee.waitFor(
        "!!document.querySelector('.draft-file img') && !document.querySelector('fieldset:disabled')",
      );
      await employee.input('chat-body', 'Inspection photo');
      await employee.click('Send message');
      await manager.waitFor(
        "!!document.querySelector('#chat-messages img') && document.querySelector('#chat-messages img').naturalWidth>0",
        12000,
      );
      await manager.screenshot('facility-chat-desktop.png');
      await employee.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      assert.equal(
        await employee.evaluate('document.documentElement.scrollWidth<=innerWidth'),
        true,
      );
      await employee.screenshot('facility-chat-mobile.png');
      await employee.send('Emulation.setDeviceMetricsOverride', {
        width: 1366,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await channel(manager, 'Site announcements');
      await manager.input('chat-body', 'Safety briefing at 10:00. Please acknowledge.');
      await manager.evaluate("document.querySelector('input[name=acknowledgement]').click()");
      await manager.click('Review audience');
      await manager.waitFor("document.body.innerText.includes('Audience reviewed: 3 people')");
      await manager.click('Send message');
      await channel(employee, 'Site announcements');
      await employee.click('I acknowledge');
      await manager.waitFor("document.body.innerText.includes('1 / 2 acknowledged')", 12000);
      await manager.screenshot('facility-announcement-desktop.png');
      await channel(employee, 'Packaging chat');
      await channel(manager, 'Packaging chat');
      await manager.waitFor(
        "document.querySelector('.chat-presence')?.textContent.includes('Daniel Facility')",
        12000,
      );
      await admin.click('Roles');
      await admin.evaluate(
        "Array.from(document.querySelectorAll('.card')).find(c=>c.innerText.includes('Colleagues 9400')).querySelector('button').click()",
      );
      await admin.waitFor("!!document.querySelector('input[name=perm-send]')");
      await admin.evaluate("document.querySelector('input[name=perm-send]').click()");
      await admin.click('Save changes');
      await admin.waitFor("!document.querySelector('.editor')");
      await employee.waitFor(
        "!document.querySelector('.composer') && document.body.innerText.includes('Your role can read this channel')",
        12000,
      );
      assert.equal(
        (await f.send(f.users[1], f.teamChannel.id, 'Attempt after rights removed')).status,
        403,
      );
      const restricted = f.ok(
        await c.request('facility-chat/restrictions', {
          employeeId: 9402,
          channelId: f.teamChannel.id,
          kind: 'Suspended',
          reason: 'Verify active socket revocation',
        }),
      );
      await employee.waitFor(
        "!document.querySelector('#chat-messages') && !Array.from(document.querySelectorAll('.channel-button')).some(b=>b.textContent.includes('Packaging chat'))",
        12000,
      );
      await manager.waitFor(
        "document.querySelector('.chat-presence')?.textContent.includes('Only you')",
        12000,
      );
      f.ok(
        await c.request('facility-chat/restrictions/' + restricted.id + '/remove', {
          version: restricted.version,
          reason: 'Verification complete',
        }),
      );
      await employee.waitFor(
        "Array.from(document.querySelectorAll('.channel-button')).some(b=>b.textContent.includes('Packaging chat'))",
        12000,
      );
      await channel(employee, 'Packaging chat');
      await employee.send('Page.reload');
      await employee.waitFor("!!document.querySelector('.channel-list')");
      await channel(employee, 'Packaging chat');
      await employee.waitFor(
        "document.querySelector('#chat-messages').innerText.includes('Guard inspected')",
      );
      for (const b of browsers) assert.deepEqual(b.errors, []);
      console.log(
        'Channel presence, typing, view changes, facility configuration, access preview, native WebSocket messages/replies/images, acknowledgement, role revocation, suspension, persisted history and mobile layout passed.',
      );
    } finally {
      await Promise.allSettled(browsers.map((b) => b.close()));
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
      '--test-name-pattern=browser facility chat workflow',
      'scripts/api-contracts.test.mjs',
    ],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        CSM_FACILITY_CHAT_BROWSER: '1',
        CSM_PROXY_TEST: '1',
        CSM_PROXY_ORIGIN: 'http://localhost:' + port,
      },
    },
  );
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
}
