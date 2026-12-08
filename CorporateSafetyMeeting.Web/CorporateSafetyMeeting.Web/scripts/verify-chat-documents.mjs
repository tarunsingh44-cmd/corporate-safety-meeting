import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { writeFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { verifyWebRtcProxy } from './verify-webrtc-proxy.mjs';
import { mediaBrowser } from './media-browser.mjs';
import { chatFixture } from './facility-chat-contracts.mjs';
import { pdf } from './chat-document-fixture.mjs';
export async function verifyChatDocuments(context) {
  return verifyWebRtcProxy(context, async (c) => {
    const f = await chatFixture(c, 10300),
      browsers = [];
    const folder = resolve('.angular/cache/document-browser-' + process.pid);
    await mkdir(folder, { recursive: true });
    const source = join(folder, 'Safety instructions.pdf'),
      bytes = pdf('Wear eye protection when inspecting machinery.');
    await writeFile(source, bytes);
    const open = async (employee, label) => {
      const b = await mediaBrowser(c.apiUrl, label, c.browserOptions);
      browsers.push(b);
      await b.send('Page.navigate', { url: b.appUrl + 'chat' });
      await b.input('username', 'facility-' + employee);
      await b.input('password', f.password);
      await b.click('Sign in');
      await b.waitFor(
        "Array.from(document.querySelectorAll('.channel-button')).some(b=>b.textContent.includes('Packaging chat'))",
      );
      await b.evaluate(
        "Array.from(document.querySelectorAll('.channel-button')).find(b=>b.textContent.includes('Packaging chat')).click()",
      );
      await b.waitFor("!!document.querySelector('#chat-body')");
      return b;
    };
    try {
      const owner = await open(10301, 'document-owner'),
        reader = await open(10302, 'document-reader');
      const doc = await owner.send('DOM.getDocument'),
        picker = await owner.send('DOM.querySelector', {
          nodeId: doc.root.nodeId,
          selector: 'input[aria-label="Add documents"]',
        });
      await owner.send('DOM.setFileInputFiles', { nodeId: picker.nodeId, files: [source] });
      await owner.waitFor(
        "document.querySelector('.draft-file')?.textContent.includes('Scan passed') && !document.querySelector('fieldset:disabled')",
        60000,
      );
      assert.equal(await owner.evaluate("document.querySelectorAll('.draft-file img').length"), 0);
      await owner.screenshot('chat-document-draft.png');
      await owner.input('chat-body', 'Please read the safety instructions before the inspection.');
      await owner.click('Send message');
      await reader.waitFor("!!document.querySelector('.document-card')", 20000);
      assert.equal(
        await reader.evaluate(
          "document.querySelector('.document-card').textContent.includes('Scan passed')",
        ),
        true,
      );
      assert.equal(
        await reader.evaluate("document.querySelectorAll('.document-card img').length"),
        0,
      );
      const downloads = join(folder, 'downloads');
      await mkdir(downloads, { recursive: true });
      await reader.send('Browser.setDownloadBehavior', {
        behavior: 'allow',
        downloadPath: downloads,
      });
      await reader.evaluate("document.querySelector('.document-card').click()");
      let downloaded;
      for (let i = 0; i < 100; i++) {
        downloaded = (await readdir(downloads)).find((x) => x.endsWith('.pdf'));
        if (downloaded) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.equal(downloaded, 'Safety instructions.pdf');
      assert.deepEqual(await readFile(join(downloads, downloaded)), bytes);
      await reader.screenshot('chat-document-download.png');
      await reader.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      assert.equal(await reader.evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
      await reader.screenshot('chat-document-mobile.png');
      const message = f
        .ok(await f.users[0].request('facility-chat/channels/' + f.teamChannel.id + '/messages'))
        .messages.at(-1);
      f.ok(
        await f.users[0].request('facility-chat/messages/' + message.id + '/remove', {
          version: message.version,
          reason: 'Browser removal verification',
        }),
      );
      await reader.waitFor("!document.querySelector('.document-card')", 15000);
      const status = await reader.evaluate(
        "(async()=>{const r=await fetch('/api/facility-chat/documents/" +
          message.attachments[0].id +
          "');return r.status;})()",
      );
      assert.equal(status, 404);
      for (const b of browsers) assert.deepEqual(b.errors, []);
      console.log(
        'Two-browser documents: real Defender scan, file picker, private draft, message card, native download with exact bytes, removal revocation and mobile layout passed.',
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
      '--test-name-pattern=browser chat documents workflow',
      'scripts/api-contracts.test.mjs',
    ],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        CSM_CHAT_DOCUMENTS_BROWSER: '1',
        CSM_PROXY_TEST: '1',
        CSM_PROXY_ORIGIN: 'http://localhost:' + port,
      },
    },
  );
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
}
