import assert from 'node:assert/strict';
import { HubConnectionBuilder, HttpTransportType, HttpClient, HttpResponse, LogLevel } from '@microsoft/signalr';
import WebSocket from 'ws';
import { isolatedFetch } from './auth-client.mjs';

export async function connectRoom(apiUrl, client, options = {}) {
  assert.match(apiUrl, /^https:\/\/127\.0\.0\.1:\d+$/);
  const headers = { ...client.headers(), Origin: options.origin ?? 'http://localhost:4200' };
  class LocalHttp extends HttpClient {
    async send(request) {
      const abort = new AbortController(); if (request.abortSignal) request.abortSignal.onabort = () => abort.abort();
      const outgoing = { ...headers, ...request.headers };
      if (request.content !== undefined) outgoing['Content-Length'] = String(Buffer.byteLength(request.content));
      const response = await isolatedFetch(request.url, { method: request.method, headers: outgoing, body: request.content, signal: abort.signal });
      return new HttpResponse(response.status, response.statusText, await response.text());
    }
    getCookieString() { return headers.Cookie; }
  }
  class LocalSocket extends WebSocket {
    constructor(url, protocols, config) { super(url, protocols, { ...config, rejectUnauthorized: false, headers: { ...config?.headers, ...headers } }); }
  }
  const hubPath=options.hubPath??'/callHub'; assert.ok(['/callHub','/guestHub','/facilityChatHub'].includes(hubPath));
  const connection = new HubConnectionBuilder().withUrl(apiUrl + hubPath, {
    transport: options.polling ? HttpTransportType.LongPolling : HttpTransportType.WebSockets,
    httpClient: new LocalHttp(), WebSocket: LocalSocket, headers
  }).configureLogging(LogLevel.None).build();
  const updates = [], closed = [];
  connection.on('RoomUpdated', value => updates.push(value)); connection.on('RoomClosed', value => closed.push(value));
  await connection.start();
  return { connection, updates, closed, join: id => connection.invoke('JoinMeeting', id), leave: () => connection.invoke('LeaveMeeting'),
    heartbeat: () => connection.invoke('Heartbeat'), stop: () => connection.stop() };
}
export async function eventually(check, message, timeout = 9000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.fail(message);
}
