import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { isolatedFetch } from './auth-client.mjs';

// Independent Chrome processes/profiles, synthetic media, real RTCPeerConnections.
// By default, interception redirects API/hub traffic to a disposable test API.
// useProxy exercises the real development proxy and native WebSocket transport instead.
export async function mediaBrowser(apiUrl, name, { useProxy = false, origin = 'http://localhost:4200', captureScreen = false } = {}) {
  assert.match(origin, /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/);
  const appUrl = origin + '/CorporateSafetyMeeting.Web/';
  const artifacts = resolve('.angular/cache'); await mkdir(artifacts, { recursive: true });
  const chrome = spawn(process.env.CHROME_BIN ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(artifacts, `media-${name}-${Date.now()}`)}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    ...(process.env.CSM_TURN_RELAY_URL ? ['--allow-loopback-in-peer-connection'] : []),
    ...(captureScreen ? ['--auto-select-desktop-capture-source=Entire screen'] : []),
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', 'about:blank'
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let socket, next = 0, closing = false; const pending = new Map(), errors = [];
  const send = (method, params = {}) => new Promise((resolveMessage, reject) => {
    const id = ++next; const timer = setTimeout(() => { pending.delete(id); reject(new Error('Timeout: ' + method)); }, method === 'Page.printToPDF' ? 60000 : 20000);
    pending.set(id, { resolve: resolveMessage, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async (expression, timeout = 25000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 100)); }
    throw new Error(`${name}: condition failed ${expression}\n${await evaluate('document.body.innerText')}`);
  };
  const click = async label => {
    await waitFor(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.matches(':disabled'))`);
    await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`);
  };
  const input = async (id, value) => { await waitFor(`!!document.getElementById(${JSON.stringify(id)}) && !document.getElementById(${JSON.stringify(id)}).matches(':disabled')`); return evaluate(`(() => {const e=document.getElementById(${JSON.stringify(id)}); e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`); };
  const screenshot = async file => {
    const metrics = await send('Page.getLayoutMetrics');
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: metrics.cssContentSize.width, height: Math.min(metrics.cssContentSize.height, 5000), scale: 1 } });
    await writeFile(join(artifacts, file), Buffer.from(result.data, 'base64'));
  };
  const close = async () => {
    if (closing) return;
    closing = true; socket?.close(); for (const entry of pending.values()) clearTimeout(entry.timer);
    if (chrome.exitCode === null) { const exited = once(chrome, 'exit'); chrome.kill(); await exited; }
  };
  try {
    const debugUrl = await new Promise((resolveReady, reject) => {
      let output = ''; const timer = setTimeout(() => reject(new Error('Chrome startup timed out')), 15000);
      chrome.once('error', error => { clearTimeout(timer); reject(error); });
      chrome.stderr.on('data', chunk => { output = (output + chunk).slice(-8000); const match = output.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+)\//); if (match) { clearTimeout(timer); resolveReady(match[1].replace('ws:', 'http:')); } });
    });
    const tab = await fetch(debugUrl + '/json/new?about:blank', { method: 'PUT' }).then(r => r.json());
    socket = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r,j) => { socket.onopen=r;socket.onerror=j; });
    socket.onmessage = event => {
      const m = JSON.parse(event.data);
      if (pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); clearTimeout(p.timer); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = m.params;
      void (async () => {
        try {
          const url = new URL(request.url), path = url.pathname + url.search;
          assert.ok(path.startsWith('/api/') || path.startsWith('/callHub') || path.startsWith('/guestHub') || path.startsWith('/facilityChatHub'));
          const response = request.method === 'OPTIONS' ? null : await isolatedFetch(apiUrl + path, { method: request.method,
            headers: { Origin: origin, 'Content-Type': request.headers['Content-Type'] ?? 'application/json', Cookie: request.headers.Cookie ?? request.headers.cookie ?? '',
              'X-CSRF-TOKEN': request.headers['X-CSRF-TOKEN'] ?? request.headers['x-csrf-token'] ?? '', ...(request.postData === undefined ? {} : { 'Content-Length': String(Buffer.byteLength(request.postData)) }) },
            body: request.postData, signal: AbortSignal.timeout(path.startsWith('/callHub') || path.startsWith('/guestHub') || path.startsWith('/facilityChatHub') ? 100000 : 15000) });
          if (closing) return;
          await send('Fetch.fulfillRequest', { requestId, responseCode: response?.status ?? 204, responseHeaders: [
            { name: 'Content-Type', value: response?.headers.get('content-type') ?? 'text/plain' },
            ...['content-disposition','cache-control','x-content-type-options'].flatMap(name => response?.headers.get(name) ? [{ name, value: response.headers.get(name) }] : []),
            ...(response?.headers.getSetCookie() ?? []).map(value => ({ name: 'Set-Cookie', value })),
            { name: 'Access-Control-Allow-Origin', value: origin }, { name: 'Access-Control-Allow-Credentials', value: 'true' },
            { name: 'Access-Control-Allow-Headers', value: 'content-type,x-csrf-token' }, { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PUT,DELETE,OPTIONS' }
          ], body: (response ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0)).toString('base64') });
        } catch (error) { if (!closing && !/Invalid InterceptionId/.test(error.message)) errors.push(error.message); }
      })();
    };
    await send('Page.enable'); await send('Runtime.enable'); await send('Security.setIgnoreCertificateErrors', { ignore: true });
    if (!useProxy) await send('Fetch.enable', { patterns: [{ urlPattern: 'https://localhost:7003/*' }, { urlPattern: origin + '/api/*' }, { urlPattern: origin + '/callHub*' }, { urlPattern: origin + '/guestHub*' }, { urlPattern: origin + '/facilityChatHub*' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      ${useProxy ? `window.testSockets=[];const NativeSocket=window.WebSocket;window.WebSocket=class extends NativeSocket {constructor(...args){super(...args);if(['/callHub','/guestHub','/facilityChatHub'].includes(new URL(args[0],location.href).pathname))window.testSockets.push(this);}};` : 'window.WebSocket = undefined; window.EventSource = undefined;'}
      window.testPeers=[];window.testTracks=[];window.testIceErrors=[];
      const NativePeer=window.RTCPeerConnection;
      window.RTCPeerConnection=class extends NativePeer {constructor(config){super(config);window.testPeers.push(this);this.addEventListener('icecandidateerror',e=>window.testIceErrors.push({code:e.errorCode,text:e.errorText}));}};
      if(navigator.mediaDevices.getDisplayMedia){const display=navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getDisplayMedia=async options=>{const stream=await display(options);window.testTracks.push(...stream.getTracks());return stream;};}
      window.testCapture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async constraints=>{const stream=await window.testCapture(constraints);window.testTracks.push(...stream.getTracks());return stream;};
    ` });
    return { send, evaluate, waitFor, click, input, screenshot, close, errors, appUrl };
  } catch (error) { await close(); throw error; }
}
