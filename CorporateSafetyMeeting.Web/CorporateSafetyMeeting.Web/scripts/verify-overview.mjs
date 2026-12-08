import assert from 'node:assert/strict';
import { mediaBrowser } from './media-browser.mjs';

// Browser walkthrough: the Overview pages through many upcoming meetings 20 at a time, filters on the server, and
// names the page in the browser tab. Requires `ng serve` on :4200.
export async function verifyOverviewBrowser({ apiUrl, request, credentials, createSeries }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const day = offset => new Intl.DateTimeFormat('en-CA').format(new Date(Date.now() + offset * 86400000));
  const series = await createSeries({ title: 'Walkthrough yard check', meetingModeId: 12 });
  for (let i = 1; i <= 25; i++)
    ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'OVW-' + i, occurrenceDate: day(i),
      scheduledStartDateTime: day(i) + 'T09:00:00', scheduledEndDateTime: day(i) + 'T09:30:00', meetingStatusId: 82, physicalLocation: i === 3 ? 'Gate 7 lobby' : 'Yard' }));
  const upcoming = ok(await request('MeetingOccurrence/overview?view=upcoming&today=' + day(0))).total;
  assert.ok(upcoming >= 25);
  const browser = await mediaBrowser(apiUrl, 'overview-admin');
  try {
    await browser.send('Page.navigate', { url: browser.appUrl + 'dashboard' });
    await browser.waitFor(`!!document.querySelector('#username')`);
    await browser.input('username', credentials.username); await browser.input('password', credentials.password); await browser.click('Sign in');
    await browser.waitFor(`document.querySelectorAll('.meeting-card').length===20 && document.querySelector('.pager')?.textContent.includes('Showing 1–20 of ${upcoming}')`);
    assert.equal(await browser.evaluate('document.title'), 'Overview · SafetyMeet');
    assert.ok(await browser.evaluate(`document.querySelector('.view-tab.selected').textContent.trim().startsWith('Upcoming')`));
    assert.ok(await browser.evaluate(`Array.from(document.querySelectorAll('.list-group-heading')).some(h=>h.textContent==='Tomorrow')`));
    await browser.screenshot('overview-page-1.png');
    await browser.click('Next');
    await browser.waitFor(`document.querySelector('.pager')?.textContent.includes('Showing 21–') && document.querySelector('.pager')?.textContent.includes('Page 2')`);
    await browser.input('meeting-search', 'gate 7');
    await browser.waitFor(`document.querySelectorAll('.meeting-card').length===1 && document.querySelector('.meeting-card').textContent.includes('Gate 7 lobby') && !document.querySelector('.pager')`);
    await browser.evaluate(`Array.from(document.querySelectorAll('.view-tab')).find(b=>b.textContent.includes('Next 7 days')).click()`);
    await browser.waitFor(`document.querySelector('.view-tab.selected')?.textContent.trim().startsWith('Next 7 days') && document.querySelectorAll('.meeting-card').length===1`);
    assert.deepEqual(browser.errors, []);
  } finally { await browser.close(); }
}
