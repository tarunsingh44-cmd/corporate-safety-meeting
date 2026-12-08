import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { verifyWebRtcProxy } from './verify-webrtc-proxy.mjs';
import { mediaBrowser } from './media-browser.mjs';
import { chatFixture } from './facility-chat-contracts.mjs';
export async function verifyChatGroups(context) {
  return verifyWebRtcProxy(context, async (c) => {
    const f = await chatFixture(c, 10500),
      browsers = [];
    await f.assign(10503, f.team.id, false);
    const open = async (id, label) => {
      const b = await mediaBrowser(c.apiUrl, label, c.browserOptions);
      browsers.push(b);
      await b.send('Page.navigate', { url: b.appUrl + 'chat' });
      await b.input('username', 'facility-' + id);
      await b.input('password', f.password);
      await b.click('Sign in');
      await b.waitFor("!!document.querySelector('.channel-button')");
      return b;
    };
    const selectOption = (b, id, text) =>
      b.evaluate(
        '(()=>{const e=document.getElementById(' +
          JSON.stringify(id) +
          ');e.value=Array.from(e.options).find(o=>o.textContent.includes(' +
          JSON.stringify(text) +
          ")).value;e.dispatchEvent(new Event('change',{bubbles:true}));})()",
      );
    const memberButton = async (b, name, button) => {
      await b.waitFor(
        "Array.from(document.querySelectorAll('.member-list li')).some(e=>e.textContent.includes(" +
          JSON.stringify(name) +
          ")&&Array.from(e.querySelectorAll('button')).some(b=>b.textContent.trim()===" +
          JSON.stringify(button) +
          '&&!b.disabled))',
      );
      await b.evaluate(
        "Array.from(Array.from(document.querySelectorAll('.member-list li')).find(e=>e.textContent.includes(" +
          JSON.stringify(name) +
          ")).querySelectorAll('button')).find(b=>b.textContent.trim()===" +
          JSON.stringify(button) +
          ').click()',
      );
    };
    const capture = async (b, file) => {
      const clip = await b.evaluate(
        "(()=>{const r=document.querySelector('.group-panel').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()",
      );
      const shot = await b.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip,
      });
      await writeFile('.angular/cache/' + file, Buffer.from(shot.data, 'base64'));
    };
    const chooseGroup = async (b) => {
      await b.waitFor(
        "Array.from(document.querySelectorAll('.channel-button')).some(e=>e.textContent.includes('Inspection team'))",
        20000,
      );
      await b.evaluate(
        "Array.from(document.querySelectorAll('.channel-button')).find(e=>e.textContent.includes('Inspection team')).click()",
      );
      await b.waitFor(
        "document.querySelector('.conversation-header h2')?.textContent.includes('Inspection team')",
      );
    };
    try {
      const owner = await open(10502, 'group-owner'),
        member = await open(10501, 'group-member');
      await owner.click('Private groups');
      await owner.click('New group');
      await owner.input('group-name', 'Inspection team');
      await selectOption(owner, 'group-source', 'Packaging chat');
      await owner.waitFor(
        "Array.from(document.querySelectorAll('.candidate-list label')).some(e=>e.textContent.includes('Mira Facility'))",
      );
      await owner.evaluate(
        "Array.from(document.querySelectorAll('.candidate-list label')).find(e=>e.textContent.includes('Mira Facility')).querySelector('input').click()",
      );
      assert.equal(
        await owner.evaluate(
          "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Create group').disabled",
        ),
        true,
      );
      await owner.evaluate("document.querySelector('#group-history').click()");
      await capture(owner, 'chat-group-create.png');
      await owner.click('Create group');
      await owner.waitFor(
        "document.querySelector('.conversation-header h2')?.textContent.includes('Inspection team')",
      );
      await chooseGroup(member);
      await owner.input('chat-body', 'Inspection starts at the north gate.');
      await owner.click('Send message');
      await member.waitFor(
        "document.querySelector('#chat-messages')?.textContent.includes('Inspection starts at the north gate.')",
        20000,
      );
      await owner.click('People & tools');
      await owner.click('Group members & settings');
      await owner.waitFor("!!document.querySelector('#group-rename')");
      await memberButton(owner, 'Mira Facility', 'Make manager');
      await owner.click('Confirm change');
      await owner.waitFor(
        "Array.from(document.querySelectorAll('.member-list li')).some(e=>e.textContent.includes('Mira Facility')&&e.textContent.includes('Manager'))",
      );
      await owner.click('Add members');
      await owner.waitFor(
        "Array.from(document.querySelectorAll('.person')).some(e=>e.textContent.includes('Ravi Other'))",
      );
      await owner.evaluate(
        "Array.from(document.querySelectorAll('.person')).find(e=>e.textContent.includes('Ravi Other')).querySelector('button').click()",
      );
      await owner.evaluate("document.querySelector('#group-add-history').click()");
      await owner.click('Confirm change');
      await owner.waitFor(
        "document.querySelector('.member-list')?.textContent.includes('Ravi Other')",
      );
      await capture(owner, 'chat-group-members.png');
      await owner.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: true,
      });
      assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
      await owner.screenshot('chat-group-mobile.png');
      await owner.send('Emulation.clearDeviceMetricsOverride');
      await memberButton(owner, 'Mira Facility', 'Remove member');
      await owner.click('Confirm change');
      await member.waitFor(
        "!document.querySelector('.conversation-header h2')?.textContent.includes('Inspection team')",
        20000,
      );
      assert.equal(
        await member.evaluate(
          "document.querySelector('#chat-messages')?.textContent.includes('Inspection starts at the north gate.')??false",
        ),
        false,
      );
      await owner.click('Archive group');
      await owner.click('Confirm change');
      await owner.waitFor(
        "document.querySelector('.group-panel h3')?.textContent.includes('Archived')",
      );
      await owner.click('Restore group');
      await owner.click('Confirm change');
      await owner.waitFor(
        "document.querySelector('.group-panel h3')?.textContent.includes('Active')",
      );
      await memberButton(owner, 'Ravi Other', 'Make owner');
      await owner.click('Confirm change');
      await owner.waitFor(
        "document.querySelector('.group-panel')?.textContent.includes('Your role: Manager')",
      );
      await owner.click('Leave group');
      await owner.click('Confirm change');
      await owner.waitFor("!document.querySelector('.member-list')");
      for (const b of browsers) assert.deepEqual(b.errors, []);
      await writeFile(
        '.angular/cache/chat-groups-evidence.json',
        JSON.stringify(
          {
            created: true,
            historyConfirmation: true,
            privateMessages: true,
            roles: true,
            addRemove: true,
            accessRevocation: true,
            archiveRestore: true,
            transferLeave: true,
            mobile390px: true,
          },
          null,
          2,
        ),
      );
      console.log(
        'Private group browser workflow passed creation, history consent, messaging, membership roles, removal, archive/restore, transfer/leave and mobile layout.',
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
      '--test-name-pattern=browser chat groups workflow',
      'scripts/api-contracts.test.mjs',
    ],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        CSM_CHAT_GROUPS_BROWSER: '1',
        CSM_PROXY_TEST: '1',
        CSM_PROXY_ORIGIN: 'http://localhost:' + port,
      },
    },
  );
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
}
