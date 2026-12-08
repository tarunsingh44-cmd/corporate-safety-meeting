import assert from 'node:assert/strict';
import { mediaBrowser } from './media-browser.mjs';

// Browser walkthrough: an employee reports an incident; an administrator creates its review meeting,
// unticks one suggested person, adds another, and lands on the participant list. Requires `ng serve` on :4200.
export async function verifyIncidentBrowser({ apiUrl, request, sql, credentials }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-incident-browser-2026!';
  sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (7401,'Rina Reporter','IB7401','ib1@example.invalid','N'),(7402,'Wendy Witness','IB7402','ib2@example.invalid','N'),
    (7403,'Omar Operator','IB7403','ib3@example.invalid','N'),(7404,'Ella Extra','IB7404','ib4@example.invalid','N');
    INSERT INTO "MeetingType" ("MeetingTypeId","MeetingTypeName","IsRecurringAllowed","IsDeleted") OVERRIDING SYSTEM VALUE
    VALUES (24,'Incident Review Meeting','N','N') ON CONFLICT DO NOTHING;`);
  ok(await request('accounts', { employeeId: 7401, username: 'incident-browser', role: 'Employee', temporaryPassword: password }));
  sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=7401`);

  const visit = (b, route) => b.send('Page.navigate', { url: b.appUrl + route });
  const signIn = async (b, username, secret) => {
    await b.waitFor(`!!document.querySelector('#username')`); await b.input('username', username); await b.input('password', secret); await b.click('Sign in');
  };
  const choose = async (b, selector, label) => {
    await b.waitFor(`Array.from(document.querySelector(${JSON.stringify(selector)})?.options ?? []).some(o=>o.textContent.includes(${JSON.stringify(label)}))`);
    await b.evaluate(`(() => { const s=document.querySelector(${JSON.stringify(selector)}); s.value=Array.from(s.options).find(o=>o.textContent.includes(${JSON.stringify(label)})).value; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  };
  const row = `Array.from(document.querySelectorAll('tbody tr')).find(r=>r.textContent.includes('Ladder slipped on wet floor'))`;
  const browsers = [];
  try {
    const employee = await mediaBrowser(apiUrl, 'incident-employee'); browsers.push(employee);
    await visit(employee, 'incidents'); await signIn(employee, 'incident-browser', password);
    await employee.waitFor(`document.querySelector('h1')?.textContent==='Incidents' && !!document.querySelector('nav a[href$="/incidents"]')`);
    await employee.click('Report an incident');
    await employee.input('incident-title', 'Ladder slipped on wet floor');
    await choose(employee, '#incident-type', 'Near miss'); await choose(employee, '#incident-severity', 'Medium');
    await employee.input('incident-when', '2026-11-28T09:30'); await employee.input('incident-location', 'Packing hall');
    await employee.input('incident-description', 'Ladder base slid on a wet patch while a technician was climbing.');
    assert.match(await employee.evaluate(`document.getElementById('incident-reporter').value`), /Rina Reporter \(you\)/);
    await choose(employee, '#witness-pick', 'Wendy Witness'); await choose(employee, '#involved-pick', 'Omar Operator');
    await employee.waitFor(`document.querySelectorAll('.chip').length===2 && document.querySelector('#witness-pick').selectedOptions[0]?.textContent.includes('Add a witness')`);
    await employee.screenshot('incident-report-form.png');
    await employee.click('Submit incident');
    await employee.waitFor(`document.querySelector('.alert-success')?.textContent.includes('submitted') && !!(${row})`);
    // The reporter may correct their Open report, but cannot arrange meetings or change its status.
    assert.equal(await employee.evaluate(`(${row}).textContent.includes('Awaiting review') && Array.from((${row}).querySelectorAll('button')).map(b=>b.textContent.trim()).join('|')==='Correct report'`), true, 'employees cannot create meetings');

    const admin = await mediaBrowser(apiUrl, 'incident-admin'); browsers.push(admin);
    await visit(admin, 'incidents'); await signIn(admin, credentials.username, credentials.password);
    const createButton = `Array.from((${row})?.querySelectorAll('button') ?? []).find(b=>b.textContent.trim()==='Create meeting')`;
    await admin.waitFor(`!!(${createButton}) && !(${createButton}).disabled`);
    await admin.evaluate(`(${createButton}).click()`);
    await admin.waitFor(`document.getElementById('incident-meeting-title')?.value==='Incident review: Ladder slipped on wet floor' && document.querySelectorAll('.candidate-list li').length===3`);
    assert.equal(await admin.evaluate(`Array.from(document.querySelectorAll('.candidate-list input')).every(i=>i.checked)`), true, 'everyone named starts selected');
    await admin.evaluate(`Array.from(document.querySelectorAll('.candidate-list li')).find(l=>l.textContent.includes('Omar Operator')).querySelector('input').click()`);
    await choose(admin, '#add-participant', 'Ella Extra');
    await admin.waitFor(`document.querySelectorAll('.candidate-list li').length===4 && document.querySelector('.count')?.textContent.includes('4 will be invited')`);
    await admin.screenshot('incident-meeting-form.png');
    await admin.click('Create meeting');
    await admin.waitFor(`!!document.getElementById('incident-meeting-created') && (${row}).textContent.includes('Scheduled')`);
    const id = Number(sql(`SELECT "MeetingOccurrenceId" FROM "Incident" WHERE "Title"='Ladder slipped on wet floor'`));
    assert.equal(sql(`SELECT string_agg("EmployeeId"::text, ',' ORDER BY "EmployeeId") FROM "MeetingParticipant" WHERE "MeetingOccurrenceId"=${id}`), '31,7401,7402,7404');
    await admin.screenshot('incident-meeting-created.png');
    await admin.evaluate(`Array.from(document.querySelectorAll('#incident-meeting-created a')).find(a=>a.textContent.trim()==='Manage participants').click()`);
    await admin.waitFor(`location.href.includes('occurrenceId=${id}') && ['Rina Reporter','Wendy Witness','Ella Extra'].every(n=>document.body.innerText.includes(n))`);
    await admin.screenshot('incident-participants.png');
    for (const b of browsers) assert.deepEqual(b.errors, []);
  } finally { for (const b of browsers) await b.close(); }
}
