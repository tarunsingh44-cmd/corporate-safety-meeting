import assert from 'node:assert/strict';
import { request as httpsRequest } from 'node:https';

// Certificate relaxation is restricted to the disposable loopback API. No global TLS override.
export function isolatedFetch(url, options = {}) {
  assert.match(url, /^https:\/\/127\.0\.0\.1:\d+\/(?:api\/|(?:callHub|guestHub|facilityChatHub)(?:[/?]|$))/);
  return new Promise((resolve, reject) => {
    const outgoing = httpsRequest(url, { method: options.method ?? 'GET', headers: options.headers,
      signal: options.signal ?? AbortSignal.timeout(10000), rejectUnauthorized: false }, incoming => {
      const chunks = [];
      incoming.on('data', chunk => chunks.push(chunk)); incoming.on('error', reject);
      incoming.on('end', () => {
        const headers = new Headers();
        for (const [name, value] of Object.entries(incoming.headers))
          for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) headers.append(name, item);
        const body = [204, 205, 304].includes(incoming.statusCode) ? null : Buffer.concat(chunks);
        resolve(new Response(body, { status: incoming.statusCode, headers }));
      });
    });
    outgoing.on('error', reject); outgoing.end(options.body);
  });
}

// A real cookie/CSRF client. Test traffic uses the same login endpoints as the UI.
export function authClient(getUrl) {
  const cookies = new Map();
  let csrfToken = '';
  const headers = () => ({ Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; '), 'X-CSRF-TOKEN': csrfToken });
  async function request(path, body, method = body === undefined ? 'GET' : 'POST', options = {}) {
    const outgoing = { 'Content-Type': 'application/json', ...(body === undefined ? {} : { 'Content-Length': String(Buffer.byteLength(JSON.stringify(body))) }), ...headers(), ...options.headers };
    if (options.csrf === false) delete outgoing['X-CSRF-TOKEN'];
    if (options.cookies === false) delete outgoing.Cookie;
    const response = await isolatedFetch(`${getUrl()}/api/${path}`, {
      method, headers: outgoing,
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000), redirect: 'manual'
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';'); const index = pair.indexOf('=');
      cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    const text = await response.text();
    assert.match(response.headers.get('content-type') ?? '', /application\/json/, `${path}: HTTP ${response.status} ${text.slice(0, 500)}`);
    const data = JSON.parse(text);
    if (data.data?.csrfToken) csrfToken = data.data.csrfToken;
    return { status: response.status, body: data, headers: response.headers };
  }
  return { request, headers, reset: () => { cookies.clear(); csrfToken = ''; } };
}
