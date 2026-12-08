import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadProxyConfiguration } from '../node_modules/@angular/build/src/utils/load-proxy-config.js';

// Use Angular's actual glob conversion: matching only the raw JSON misses this regression.
test('SignalR connection URLs, including query strings, reach the WebSocket-enabled API proxy', async () => {
  const config = await loadProxyConfiguration(process.cwd(), 'proxy.conf.json');
  const matching = path => Object.entries(config).filter(([key]) => key.startsWith('^') ? new RegExp(key).test(path) : path.startsWith(key));
  for (const path of ['/facilityChatHub','/facilityChatHub?id=chat-token','/facilityChatHub/negotiate?negotiateVersion=1', '/guestHub', '/guestHub?id=guest-token', '/guestHub/negotiate?negotiateVersion=1', '/callHub', '/callHub?id=connection-token', '/callHub?id=connection-token&_=123', '/callHub/negotiate?negotiateVersion=1', '/callHub/']) {
    const matches = matching(path);
    assert.equal(matches.length, 1, path);
    assert.equal(matches[0][1].target, 'https://localhost:7003');
    assert.equal(matches[0][1].ws, true);
  }
  for (const path of ['/facilityChatHubOther','/guestHubOther', '/callHubOther', '/callHubOther?id=x', '/CorporateSafetyMeeting.Web/meeting-room/42']) {
    assert.equal(matching(path).length, 0, path);
  }
  assert.equal(matching('/api/MeetingOccurrence/42')[0][1].target, 'https://localhost:7003');
});
