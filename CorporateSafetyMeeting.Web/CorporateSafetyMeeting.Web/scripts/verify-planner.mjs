import assert from 'node:assert/strict';
import { mediaBrowser } from './media-browser.mjs';

// Browser walkthrough: an administrator plans a weekly meeting with participants on one page, then adds two more
// people to every upcoming meeting from the participants page. Requires `ng serve` on :4200.
export async function verifyPlannerBrowser({ apiUrl, sql, credentials }) {
  sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (7601,'Priya Patel','PB7601','pb1@example.invalid','N'),(7602,'Marcus Lee','PB7602','pb2@example.invalid','N'),
    (7603,'Nadia Khan','PB7603','pb3@example.invalid','N'),(7604,'Owen Shah','PB7604','pb4@example.invalid','N') ON CONFLICT DO NOTHING;`);
  const visit = (b, route) => b.send('Page.navigate', { url: b.appUrl + route });
  const choose = async (b, selector, label) => {
    await b.waitFor(`Array.from(document.querySelector(${JSON.stringify(selector)})?.options ?? []).some(o=>o.textContent.includes(${JSON.stringify(label)}))`);
    await b.evaluate(`(() => { const s=document.querySelector(${JSON.stringify(selector)}); s.value=Array.from(s.options).find(o=>o.textContent.includes(${JSON.stringify(label)})).value; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  };
  const tick = (b, name) => b.evaluate(`Array.from(document.querySelectorAll('app-people-picker li')).find(l=>l.textContent.includes(${JSON.stringify(name)})).querySelector('input').click()`);
  const browser = await mediaBrowser(apiUrl, 'planner-admin');
  try {
    await visit(browser, 'plan-meeting');
    await browser.waitFor(`!!document.querySelector('#username')`);
    await browser.input('username', credentials.username); await browser.input('password', credentials.password); await browser.click('Sign in');
    await browser.waitFor(`document.querySelector('h1')?.textContent==='Plan a meeting' && !!document.getElementById('plan-title') && !!document.querySelector('nav a[href$="/plan-meeting"]')`);
    await browser.input('plan-title', 'Packing hall weekly huddle');
    await choose(browser, '#plan-type', 'Recurring allowed');
    await choose(browser, '#plan-repeat', 'Weekly');
    await browser.waitFor(`document.querySelectorAll('.days input:checked').length===1 && !!document.querySelector('input[name=count]')`);
    await browser.evaluate(`(() => { const e=document.querySelector('input[name=count]'); e.value='4'; e.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await browser.waitFor(`document.querySelector('.summary')?.textContent.includes('4 meetings in total')`);
    await browser.input('plan-people-search', 'PB760');
    await browser.waitFor(`document.querySelectorAll('app-people-picker li').length===4`);
    await tick(browser, 'Priya Patel'); await tick(browser, 'Marcus Lee');
    await browser.waitFor(`document.querySelector('.picked')?.textContent.includes('2 selected')`);
    await browser.screenshot('planner-form.png');
    await browser.click('Create meetings');
    await browser.waitFor(`document.getElementById('plan-result')?.textContent.includes('4 meetings are scheduled')`);
    const series = Number(sql(`SELECT "MeetingSeriesId" FROM "MeetingSeries" WHERE "Title"='Packing hall weekly huddle'`));
    assert.equal(sql(`SELECT count(DISTINCT o."MeetingOccurrenceId")||'|'||count(*) FROM "MeetingOccurrence" o JOIN "MeetingParticipant" p USING ("MeetingOccurrenceId") WHERE o."MeetingSeriesId"=${series}`), '4|12');
    await browser.screenshot('planner-created.png');

    await browser.evaluate(`Array.from(document.querySelectorAll('#plan-result a')).find(a=>a.textContent.trim()==='Review participants').click()`);
    await browser.waitFor(`location.href.includes('occurrenceId=') && document.body.innerText.includes('Priya Patel') && !!document.querySelector('.series-list')`);
    await browser.click('+ Add people');
    await browser.input('bulk-people-search', 'PB760');
    await browser.waitFor(`Array.from(document.querySelectorAll('app-people-picker li')).filter(l=>l.querySelector('input:disabled')).length===2`);
    await tick(browser, 'Nadia Khan'); await tick(browser, 'Owen Shah');
    await browser.evaluate(`document.querySelector('input[name=bulk-scope][value=series]').click()`);
    await browser.screenshot('planner-add-people.png');
    await browser.click('Add 2 people');
    await browser.waitFor(`document.querySelector('.alert-success')?.textContent.includes('Added to 4 upcoming meetings') && document.querySelector('.series-list')?.textContent.includes('Owen Shah')`);
    assert.equal(sql(`SELECT count(*) FROM "MeetingOccurrence" o JOIN "MeetingParticipant" p USING ("MeetingOccurrenceId") WHERE o."MeetingSeriesId"=${series}`), '20');
    await browser.screenshot('planner-participants.png');
    assert.deepEqual(browser.errors, []);
  } finally { await browser.close(); }
}
