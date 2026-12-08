import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { verifyWebRtcProxy } from './verify-webrtc-proxy.mjs';
import { mediaBrowser } from './media-browser.mjs';
import { retentionFixture } from './chat-retention-contracts.mjs';
export async function verifyChatRetention(context) {
  return verifyWebRtcProxy(context, async (c) => {
    const f = await retentionFixture(c, 10700),
      browsers = [];
    const open = async (name, user, password, path) => {
      const b = await mediaBrowser(c.apiUrl, name, c.browserOptions);
      browsers.push(b);
      await b.send('Page.navigate', { url: b.appUrl + path });
      await b.input('username', user);
      await b.input('password', password);
      await b.click('Sign in');
      return b;
    };
    const capture = async (b, file, selector) => {
      const clip = await b.evaluate(
        '(()=>{const r=document.querySelector(' +
          JSON.stringify(selector) +
          ').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()',
      );
      const shot = await b.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip,
      });
      await writeFile('.angular/cache/' + file, Buffer.from(shot.data, 'base64'));
    };
    try {
      const admin = await open(
          'retention-admin',
          c.credentials.username,
          c.credentials.password,
          'facilities',
        ),
        reader = await open('retention-reader', 'facility-10702', f.password, 'chat');
      await reader.waitFor(
        "Array.from(document.querySelectorAll('.channel-button')).some(e=>e.textContent.includes('Packaging chat'))",
      );
      await reader.evaluate(
        "Array.from(document.querySelectorAll('.channel-button')).find(e=>e.textContent.includes('Packaging chat')).click()",
      );
      await reader.waitFor(
        "document.querySelector('#chat-messages')?.textContent.includes('REVISED_CONTENT_FOR_RETENTION')",
      );
      await admin.click('Retention');
      await admin.waitFor("!!document.querySelector('#retention-channel')");
      await admin.evaluate(
        "(()=>{const e=document.getElementById('retention-channel');e.value=Array.from(e.options).find(o=>o.textContent.includes('Packaging chat')).value;e.dispatchEvent(new Event('change',{bubbles:true}));})()",
      );
      await admin.waitFor("!!document.querySelector('#retention-enabled')");
      assert.equal(
        await admin.evaluate("document.querySelector('#retention-enabled').checked"),
        false,
      );
      assert.equal(
        await admin.evaluate(
          "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Preview cleanup').disabled",
        ),
        true,
      );
      await admin.evaluate("document.querySelector('#retention-enabled').click()");
      await admin.input('retention-days', '30');
      await admin.input(
        'retention-policy-reason',
        'Retain recent chat and review older inspection discussion',
      );
      await admin.click('Save policy');
      await admin.waitFor(
        "!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Preview cleanup').disabled",
      );
      assert.equal(
        f.sql(`SELECT "Body" FROM "FacilityChatMessage" WHERE "Id"=${f.message.id}`).trim(),
        'REVISED_CONTENT_FOR_RETENTION',
      );
      await admin.click('Preview cleanup');
      await admin.waitFor("!!document.querySelector('.retention-preview')");
      assert.equal(
        await admin.evaluate(
          "document.querySelector('.retention-preview').textContent.includes('REVISED_CONTENT_FOR_RETENTION')",
        ),
        false,
      );
      await capture(admin, 'chat-retention-preview.png', '.preview-section');
      await admin.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      assert.equal(await admin.evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
      await admin.screenshot('chat-retention-mobile.png');
      await admin.send('Emulation.clearDeviceMetricsOverride');
      assert.equal(
        await admin.evaluate(
          "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Remove reviewed content').disabled",
        ),
        true,
      );
      await admin.evaluate("document.querySelector('#retention-confirmed').click()");
      await admin.input('retention-confirmation', 'REMOVE CONTENT');
      await admin.input(
        'retention-cleanup-reason',
        'Reviewed this training batch; keep protected references',
      );
      await admin.click('Remove reviewed content');
      await admin.waitFor(
        "document.querySelector('.retention-panel .alert-success')?.textContent.includes('Removed content from 2 messages')",
        30000,
      );
      await reader.waitFor(
        "document.querySelector('#chat-messages')?.textContent.includes('Removed by retention policy')&&!document.querySelector('#chat-messages')?.textContent.includes('REVISED_CONTENT_FOR_RETENTION')",
        20000,
      );
      assert.equal(
        await reader.evaluate(
          "document.querySelector('#chat-messages').textContent.includes('Pinned inspection reference')",
        ),
        true,
      );
      assert.equal(
        await reader.evaluate(
          "document.querySelector('#chat-messages').textContent.includes('Current follow-up')",
        ),
        true,
      );
      await capture(admin, 'chat-retention-history.png', '.retention-panel');
      assert.equal(
        (await f.messages(f.reader, f.dm.id)).messages[0].body,
        'PRIVATE_DIRECT_CONTENT',
      );
      assert.equal(
        (await f.messages(f.reader, f.group.id)).messages[0].body,
        'PRIVATE_GROUP_CONTENT',
      );
      await admin.click('Preview cleanup');
      await admin.waitFor(
        "document.querySelector('.retention-preview')?.textContent.includes('Nothing to remove')",
      );
      await admin.evaluate("document.querySelector('#retention-enabled').click()");
      await admin.input('retention-policy-reason', 'Pause future reviewed cleanup');
      await admin.click('Save policy');
      await admin.waitFor(
        "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Preview cleanup').disabled&&!document.querySelector('#retention-enabled').checked",
      );
      for (const b of browsers) assert.deepEqual(b.errors, []);
      await writeFile(
        '.angular/cache/chat-retention-evidence.json',
        JSON.stringify(
          {
            disabledDefault: true,
            saveDoesNotDelete: true,
            aggregatePreview: true,
            explicitConfirmation: true,
            contentRemoved: true,
            protectedAndRecentKept: true,
            privateScopeExcluded: true,
            liveRefresh: true,
            historyAndFileStatus: true,
            mobile390px: true,
          },
          null,
          2,
        ),
      );
      console.log(
        'Retention browser workflow passed default-off policy, aggregate preview, confirmation, cleanup, protected/private/recent content, live placeholders, history and mobile layout.',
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
      '--test-name-pattern=browser chat retention workflow',
      'scripts/api-contracts.test.mjs',
    ],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        CSM_CHAT_RETENTION_BROWSER: '1',
        CSM_PROXY_TEST: '1',
        CSM_PROXY_ORIGIN: 'http://localhost:' + port,
      },
    },
  );
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
}
