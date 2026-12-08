// Real Chrome + Angular + isolated API/PostgreSQL workflow. No browser packages required.
import assert from 'node:assert/strict';
import { isolatedFetch } from './auth-client.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyParticipantsAndUi } from './verify-participants-ui.mjs';
import { verifyRoomUi } from './verify-room-ui.mjs';
import { verifyAccountsUi } from './verify-accounts-ui.mjs';
import { verifyLifecycleUi } from './verify-lifecycle-ui.mjs';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function verifyRecurrenceBrowser({ apiUrl, request, createSeries, createSchedule, credentials, setupKey, sql }) {
  const appUrl = process.env.CSM_TEST_APP_URL ?? 'http://localhost:4200/CorporateSafetyMeeting.Web/recurrence';
  assert.equal((await fetch(appUrl, { signal: AbortSignal.timeout(5000) })).status, 200, 'Start the Angular dev server first');
  assert.match(apiUrl, /^https:\/\/127\.0\.0\.1:\d+$/, 'Browser writes must target the isolated test API');
  let id, schedule, onceSeries;
  const createFixtures = async () => {
  const series = await createSeries({ title: 'Browser recurrence verification', meetingCodePrefix: 'BROWSER', isRecurring: 'Y' });
  id = series.meetingSeriesId;
  schedule = await createSchedule({ meetingSeriesId: id, startDate: '2027-01-31', startTime: '10:00:00', endTime: '11:00:00' });
  await createSchedule({ meetingSeriesId: id, startDate: '2027-02-01' });
  onceSeries = await createSeries({ title: 'Browser one-off verification', meetingCodePrefix: 'ONCE', isRecurring: 'N' });
  await createSchedule({ meetingSeriesId: onceSeries.meetingSeriesId });
  };
  const artifacts = join(webRoot, '.angular/cache');
  await mkdir(artifacts, { recursive: true });
  const profile = join(artifacts, `recurrence-chrome-${Date.now()}`);
  const chrome = spawn(process.env.CHROME_BIN ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', 'about:blank'
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let socket;
  const pending = new Map();
  const exceptions = [];
  const forwardingErrors = [];
  let nextId = 0;
  let confirmRemoval = false;
  const send = (method, params = {}) => new Promise((resolveMessage, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve: resolveMessage, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async expression => {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await new Promise(resolveDelay => setTimeout(resolveDelay, 100));
    }
    throw new Error(`Condition failed: ${expression}\n${await evaluate('document.body.innerText')}`);
  };
  const select = (elementId, value) => evaluate(`(() => {
    const input = document.getElementById(${JSON.stringify(elementId)});
    const option = Array.from(input.options).find(item => item.value === ${JSON.stringify(String(value))} || item.value.endsWith(': ' + ${JSON.stringify(String(value))}));
    if (!option) throw new Error('Missing select option');
    input.value = option.value; input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const input = (elementId, value) => evaluate(`(() => {
    const input = document.getElementById(${JSON.stringify(elementId)});
    input.value = ${JSON.stringify(String(value))}; input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const click = label => evaluate(`(() => {
    const button = Array.from(document.querySelectorAll('button')).find(item => item.textContent.trim() === ${JSON.stringify(label)});
    if (!button || button.disabled) throw new Error('Button unavailable: ' + ${JSON.stringify(label)});
    button.click();
  })()`);
  const screenshot = async name => {
    const layout = await send('Page.getLayoutMetrics');
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: layout.cssContentSize.width, height: Math.min(layout.cssContentSize.height, 7000), scale: 1 } });
    await writeFile(join(artifacts, name), Buffer.from(shot.data, 'base64'));
  };
  const rows = async seriesId => (await request('MeetingOccurrence')).body.data.filter(item => item.meetingSeriesId === seriesId);

  try {
    const debugUrl = await new Promise((resolveReady, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('Chrome did not open a debugging endpoint')), 15000);
      chrome.once('error', error => { clearTimeout(timer); reject(error); });
      chrome.once('exit', code => { clearTimeout(timer); reject(new Error(`Chrome exited ${code}`)); });
      chrome.stderr.on('data', chunk => {
        output = (output + chunk).slice(-8000);
        const match = output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+)\//);
        if (match) { clearTimeout(timer); resolveReady(match[1].replace('ws:', 'http:')); }
      });
    });
    const tab = await fetch(`${debugUrl}/json/new?about:blank`, { method: 'PUT' }).then(response => response.json());
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolveOpen, reject) => { socket.onopen = resolveOpen; socket.onerror = reject; });
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const handler = pending.get(message.id); pending.delete(message.id); clearTimeout(handler.timer);
        message.error ? handler.reject(new Error(message.error.message)) : handler.resolve(message.result);
      }
      if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text);
      if (message.method === 'Page.javascriptDialogOpening') {
        void send('Page.handleJavaScriptDialog', { accept: confirmRemoval &&
          (message.params.message.startsWith('Remove this recurrence') || message.params.message.startsWith('Remove Test ')) });
      }
      if (message.method === 'Fetch.requestPaused') {
        const { requestId, request: outgoing } = message.params;
        void (async () => {
          try {
            // Fulfill every configured API request through the disposable API, including OPTIONS.
            // Nothing is continued to the normal development API at port 7003.
            const path = new URL(outgoing.url).pathname + new URL(outgoing.url).search;
            assert.ok(path.startsWith('/api/') || path.startsWith('/callHub'));
            const response = outgoing.method === 'OPTIONS' ? null : await isolatedFetch(`${apiUrl}${path}`, {
              method: outgoing.method, headers: { 'Content-Type': outgoing.headers['Content-Type'] ?? 'application/json', ...(outgoing.postData === undefined ? {} : { 'Content-Length': String(Buffer.byteLength(outgoing.postData)) }), Origin: new URL(appUrl).origin, Cookie: outgoing.headers.Cookie ?? outgoing.headers.cookie ?? '', 'X-CSRF-TOKEN': outgoing.headers['X-CSRF-TOKEN'] ?? outgoing.headers['x-csrf-token'] ?? '' },
              body: outgoing.postData, signal: AbortSignal.timeout(path.startsWith('/callHub') ? 100000 : 10000)
            });
            await send('Fetch.fulfillRequest', { requestId, responseCode: response?.status ?? 204,
              responseHeaders: [
                { name: 'Content-Type', value: response?.headers.get('content-type') ?? 'text/plain' },
                ...(response?.headers.getSetCookie() ?? []).map(value => ({ name: 'Set-Cookie', value })),
                { name: 'Access-Control-Allow-Origin', value: new URL(appUrl).origin },
                { name: 'Access-Control-Allow-Credentials', value: 'true' },
                { name: 'Access-Control-Allow-Headers', value: 'content-type' },
                { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, DELETE, OPTIONS' }
              ], body: Buffer.from(response ? await response.text() : '').toString('base64')
            });
          } catch (error) {
            // Chrome discards intercepted requests when navigation cancels them.
            if (/Invalid InterceptionId/.test(error.message)) return;
            forwardingErrors.push(error.message);
            try { await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }); }
            catch (cancelled) { if (!/Invalid InterceptionId/.test(cancelled.message)) forwardingErrors.push(cancelled.message); }
          }
        })();
      }
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Fetch.enable', { patterns: [{ urlPattern: 'https://localhost:7003/*', requestStage: 'Request' }, { urlPattern: new URL(appUrl).origin + '/api/*', requestStage: 'Request' }, { urlPattern: new URL(appUrl).origin + '/callHub*', requestStage: 'Request' }] });
    await send('Security.setIgnoreCertificateErrors', { ignore: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: appUrl });
    await waitFor(`!!document.querySelector('#username')`);
    await waitFor("!document.querySelector('vite-error-overlay')");
    if (await evaluate("!!document.querySelector('#setup-key')")) {
      await screenshot('auth-setup-desktop.png');
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true, 'Setup fits mobile');
      await screenshot('auth-setup-mobile.png');
      await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
      await input('setup-key', setupKey); await input('display-name', 'Test employee'); await input('account-email', 'contract31@example.invalid');
      await input('existing-employee', 'CONTRACT31'); await input('username', credentials.username);
      await input('password', credentials.password); await input('confirm-password', credentials.password);
      await click('Create administrator account');
      await waitFor(`!document.querySelector('#setup-key') && document.body.innerText.includes('Your administrator account is ready')`);
    }
    await screenshot('auth-login-desktop.png');
    await input('username', credentials.username); await input('password', 'wrong-password');
    await click('Sign in'); await waitFor(`document.body.innerText.includes('Unable to sign in')`);
    await input('password', credentials.password); await click('Sign in');
    await waitFor(`!!document.querySelector('#recurrence-series')`);
    assert.equal((await request('auth/login', credentials)).status, 200);
    await createFixtures();
    await send('Page.reload', { ignoreCache: true });
    await waitFor(`document.querySelector('#recurrence-series')?.textContent.includes('Browser recurrence verification')`);
    // The menu keeps "Meeting setup" highlighted; the step bar marks the current step.
    assert.equal(await evaluate(`document.querySelector('.app-navigation a.active')?.textContent?.trim()`), 'Meeting setup');
    assert.ok(await evaluate(`document.querySelector('app-setup-tabs a[aria-current=page]')?.textContent.includes('Repeat & create')`));
    await select('recurrence-series', id);
    await waitFor(`document.body.innerText.includes('No recurrence configured yet.')`);
    assert.equal(await evaluate(`document.querySelector('#generation-schedule').selectedIndex`), 0, 'Multiple schedules require a choice');
    await click('Configure recurrence'); await waitFor(`!!document.querySelector('#recurrence-frequency')`);
    await select('recurrence-frequency', 73); await input('recurrence-count', 3); await input('recurrence-interval', 0);
    await click('Save recurrence'); await waitFor(`document.body.innerText.includes('Repeat interval must be a whole number')`);
    assert.equal((await request('MeetingRecurrence')).body.data.filter(item => item.meetingSeriesId === id).length, 0);
    await input('recurrence-interval', 1); await input('recurrence-day', 31); await click('Save recurrence');
    await waitFor(`!document.querySelector('form') && document.body.innerText.includes('Monthly') && !!document.querySelector('#generation-schedule')`);
    await select('generation-schedule', schedule.meetingScheduleId); assert.equal(await evaluate("document.querySelector('#generation-employee').readOnly"), true);
    await click('Generate occurrences');
    await waitFor(`document.body.innerText.includes('3 new occurrences generated.') && document.querySelectorAll('tbody tr').length === 3`);
    assert.deepEqual((await rows(id)).map(item => item.occurrenceDate).sort(), ['2027-01-31', '2027-02-28', '2027-03-31']);
    assert.ok((await rows(id)).every(item => item.scheduledStartDateTime.endsWith('T10:00:00')));
    await click('Generate occurrences'); await waitFor(`document.body.innerText.includes('No new occurrences.') && document.querySelectorAll('tbody tr').length === 3`);
    await click('Edit'); await waitFor(`!!document.querySelector('form')`);
    await select('recurrence-frequency', 74); await input('recurrence-day', 31); await click('Save recurrence');
    await waitFor(`!document.querySelector('form') && document.querySelector('.rule-row')?.textContent.includes('Quarterly')`);
    await click('Generate occurrences');
    await waitFor(`document.body.innerText.includes('2 new occurrences generated.') && document.querySelectorAll('tbody tr').length === 5`);
    assert.deepEqual((await rows(id)).map(item => item.occurrenceDate).sort(), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-07-31']);
    await evaluate('window.__beforeReload = true'); await send('Page.reload', { ignoreCache: true });
    await waitFor(`!window.__beforeReload && !!document.querySelector('#recurrence-series')`);
    await select('recurrence-series', id); await waitFor(`document.querySelectorAll('tbody tr').length === 5`);
    await screenshot('recurrence-desktop.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await click('Edit'); await waitFor(`!!document.querySelector('form')`);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true, 'No viewport overflow on mobile');
    await screenshot('recurrence-mobile.png');
    await click('Cancel');
    await click('Remove'); await waitFor(`!!document.querySelector('.rule-row')`); // First confirmation is declined.
    assert.equal((await request('MeetingRecurrence')).body.data.filter(item => item.meetingSeriesId === id).length, 1);
    confirmRemoval = true; await click('Remove');
    await waitFor(`document.body.innerText.includes('Recurrence removed.') && document.body.innerText.includes('No recurrence configured yet.')`);
    assert.equal((await rows(id)).length, 5);
    await select('recurrence-series', onceSeries.meetingSeriesId); assert.equal(await evaluate("document.querySelector('#generation-employee').readOnly"), true);
    await click('Generate one occurrence'); await waitFor(`document.body.innerText.includes('1 new occurrence generated.') && document.querySelectorAll('tbody tr').length === 1`);
    assert.equal((await rows(onceSeries.meetingSeriesId)).length, 1);
    await verifyParticipantsAndUi({ appUrl, send, evaluate, waitFor, click, input, select, screenshot, request,
      occurrenceId: (await rows(onceSeries.meetingSeriesId))[0].meetingOccurrenceId });
    await verifyLifecycleUi({ appUrl, send, evaluate, waitFor, click, input, screenshot, request,
      occurrenceId: (await rows(onceSeries.meetingSeriesId))[0].meetingOccurrenceId,
      cancelId: (await rows(id))[0].meetingOccurrenceId, staleId: (await rows(id))[1].meetingOccurrenceId });
    await verifyRoomUi({ apiUrl, appUrl, send, evaluate, waitFor, click, screenshot, request, createSeries, sql });
    await verifyAccountsUi({ appUrl, send, evaluate, waitFor, click, input, select, screenshot, request, credentials, createSeries });
    await send('Page.navigate', { url: new URL('account', appUrl).href });
    await waitFor(`!!document.querySelector('#current-password')`);
    await input('current-password', credentials.password); await input('new-password', credentials.password + '-browser');
    await input('confirm-new-password', credentials.password + '-browser'); await click('Change password');
    await waitFor(`!!document.querySelector('#username') && !document.querySelector('.sidebar')`);
    await screenshot('auth-login-mobile.png');
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
    await input('username', credentials.username); await input('password', credentials.password + '-browser'); await click('Sign in');
    await waitFor(`!!document.querySelector('.sidebar')`); await click('Sign out');
    await waitFor(`!!document.querySelector('#username') && !document.querySelector('.sidebar')`);
    await send('Page.navigate', { url: new URL('participants', appUrl).href });
    await waitFor(`!!document.querySelector('#username') && location.pathname.endsWith('/login')`);
    assert.deepEqual(exceptions, []); assert.deepEqual(forwardingErrors, []);
    console.log('Browser verified: live room join/leave/rejoin, multi-user presence, attendance and host end; employee provisioning/reset/disable, forced password change, scoped dashboard, host controls and guarded account routes; lifecycle start/end/cancel/reschedule, audit history, attendance closure and stale-state recovery, first-run setup, login, invalid credentials, password change, logout, guarded deep links, recurrence, participant create/edit/remove/restore, preserved IDs, contextual navigation, dashboard filters, all six pages, desktop/mobile layouts and navigation.');
  } finally {
    socket?.close();
    for (const handler of pending.values()) clearTimeout(handler.timer);
    if (chrome.exitCode === null) { const exited = once(chrome, 'exit'); chrome.kill(); await exited; }
  }
}

// CLI reuses the same schema-only disposable database lifecycle as the API suite.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const child = spawn(process.execPath, ['--test', '--test-name-pattern=browser recurrence workflow', 'scripts/api-contracts.test.mjs'], {
    cwd: webRoot, windowsHide: true, stdio: 'inherit', env: { ...process.env, CSM_BROWSER_TEST: '1', CSM_TEST_BOOTSTRAP: '1' }
  });
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
}
