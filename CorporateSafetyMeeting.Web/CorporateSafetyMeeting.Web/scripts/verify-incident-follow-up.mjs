import assert from 'node:assert/strict';
import { mediaBrowser } from './media-browser.mjs';

// Browser walkthrough: an employee reports an incident at their facility and corrects it; the site's organizer starts
// the review, closes it with an outcome and sees the history. Requires `ng serve` on :4200.
export async function verifyIncidentFollowUpBrowser({ apiUrl, request, sql }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-incidents-browser-2026!';
  sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (7981,'Iris Organizer','IB7981','ib1@example.invalid','N'),(7982,'Theo Reporter','IB7982','ib2@example.invalid','N') ON CONFLICT DO NOTHING;
    INSERT INTO "FacilityType" ("Code","Name") VALUES ('IBSITE','Site') ON CONFLICT DO NOTHING;
    INSERT INTO "Facility" ("TypeId","Code","Name") SELECT "Id",'IB-PLANT','Riverside plant' FROM "FacilityType" WHERE "Code"='IBSITE' ON CONFLICT DO NOTHING;
    INSERT INTO "EmployeeFacilityAssignment" ("EmployeeId","FacilityId","IsPrimary","Active","StartedOn")
      SELECT e, f."Id", true, true, now() FROM "Facility" f, unnest(ARRAY[7981,7982]) e WHERE f."Code"='IB-PLANT';`);
  for (const [employeeId, username, role] of [[7981, 'incidents-organizer', 'Organizer'], [7982, 'incidents-reporter', 'Employee']])
    ok(await request('accounts', { employeeId, username, role, temporaryPassword: password }));
  sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId" IN (7981,7982)`);
  const signIn = async (b, username) => {
    await b.send('Page.navigate', { url: b.appUrl + 'incidents' });
    await b.waitFor(`!!document.querySelector('#username')`);
    await b.input('username', username); await b.input('password', password); await b.click('Sign in');
    await b.waitFor(`document.querySelector('h1')?.textContent==='Incidents' && !!document.querySelector('.incident-stats')`);
  };
  const setValue = (b, selector, value) => b.evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); e.value=${JSON.stringify(value)};
    e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true})); })()`);
  const browsers = [];
  try {
    const reporter = await mediaBrowser(apiUrl, 'incidents-reporter'); browsers.push(reporter);
    await signIn(reporter, 'incidents-reporter');
    assert.equal(await reporter.evaluate('document.title'), 'Incidents · SafetyMeet');
    await reporter.click('Report an incident');
    await reporter.waitFor(`document.querySelector('#incident-facility')?.selectedOptions[0]?.textContent==='Riverside plant'`);
    await reporter.input('incident-title', 'Slip near the wash bay');
    await setValue(reporter, '#incident-type', 'Near miss'); await setValue(reporter, '#incident-severity', 'Low');
    await reporter.input('incident-description', 'Wet floor without a sign; nobody fell.');
    await reporter.click('Submit incident');
    await reporter.waitFor(`document.querySelector('.alert-success')?.textContent.includes('submitted') && document.body.innerText.includes('Slip near the wash bay')`);
    await reporter.click('Correct report');
    await reporter.waitFor(`document.querySelector('#report-title')?.textContent==='Correct the report'`);
    await reporter.input('incident-title', 'Slip hazard near the wash bay');
    await reporter.click('Save changes');
    await reporter.waitFor(`document.querySelector('.alert-success')?.textContent.includes('updated') && document.body.innerText.includes('Slip hazard near the wash bay')`);
    const id = sql(`SELECT "IncidentId" FROM "Incident" WHERE "Title"='Slip hazard near the wash bay'`);

    const organizer = await mediaBrowser(apiUrl, 'incidents-organizer'); browsers.push(organizer);
    await signIn(organizer, 'incidents-organizer');
    await organizer.waitFor(`document.body.innerText.includes('Slip hazard near the wash bay') && document.body.innerText.includes('Riverside plant')`);
    await organizer.click('Start review');
    await organizer.click('Save');
    await organizer.waitFor(`document.querySelector('.alert-success')?.textContent.includes('under review')`);
    await organizer.click('Close…');
    await organizer.click('Close incident');
    await organizer.waitFor(`document.querySelector('[role=alert]')?.textContent.includes('Describe the outcome')`);
    await organizer.input('status-note', 'Drain cleared and a permanent wet-floor sign fitted.');
    await organizer.click('Close incident');
    await organizer.waitFor(`document.querySelector('.alert-success')?.textContent.includes('closed') && Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Reopen…')`);
    await organizer.evaluate(`document.querySelector('details.incident-more').open = true`);
    await organizer.waitFor(`document.querySelector('.incident-history')?.textContent.includes('Closed') && document.querySelector('.incident-history').textContent.includes('Under review')`);
    await organizer.screenshot('incident-closed.png');
    assert.equal(sql(`SELECT "Status"||'|'||"Outcome" FROM "Incident" WHERE "IncidentId"=${id}`), 'Closed|Drain cleared and a permanent wet-floor sign fitted.');
    for (const b of browsers) assert.deepEqual(b.errors, []);
  } finally { for (const b of browsers) await b.close(); }
}
