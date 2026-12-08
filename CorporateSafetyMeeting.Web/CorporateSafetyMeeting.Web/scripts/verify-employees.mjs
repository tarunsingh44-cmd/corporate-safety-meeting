import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';

export async function verifyEmployeeBrowser({ apiUrl, request, credentials, createSeries }) {
  const browsers = [], ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const temporaryPassword = 'Synthetic-directory-onboarding-2026!', password = 'Synthetic-directory-private-2026!';
  async function visit(browser, route) { await browser.send('Page.navigate', { url: browser.appUrl + route }); }
  async function signIn(browser, username, secret) {
    await browser.waitFor(`!!document.querySelector('#username')`); await browser.input('username', username); await browser.input('password', secret); await browser.click('Sign in');
  }
  const choose = async (browser, selector, label) => {
    await browser.waitFor(`!!document.querySelector(${JSON.stringify(selector)}) && Array.from(document.querySelector(${JSON.stringify(selector)}).options).some(o=>o.textContent.includes(${JSON.stringify(label)}))`);
    return browser.evaluate(`(() => { const s=document.querySelector(${JSON.stringify(selector)}); const o=Array.from(s.options).find(o=>o.textContent.includes(${JSON.stringify(label)})); s.value=o.value; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  };
  const directoryRow = `Array.from(document.querySelectorAll('.directory-table tbody tr')).find(r=>r.textContent.includes('EMP-DIRECTORY'))`;
  const rowClick = (browser, label) => browser.evaluate(`Array.from((${directoryRow}).querySelectorAll('button,a')).find(e=>e.textContent.trim()===${JSON.stringify(label)}).click()`);
  try {
    const series = await createSeries({ title: 'Employee onboarding meeting' });
    ok(await request('MeetingSchedule', { meetingSeriesId: series.meetingSeriesId, startDate: '2027-11-01', startTime: '09:00:00', endTime: '10:00:00', timeZone: 'Asia/Kolkata', onlineMeetingEnabled: 'Y' }));
    const meeting = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'PEOPLE-' + series.meetingSeriesId, occurrenceDate: '2027-11-01', scheduledStartDateTime: '2027-11-01T09:00:00', scheduledEndDateTime: '2027-11-01T10:00:00', meetingStatusId: 82 }));
    const admin = await mediaBrowser(apiUrl, 'employees-admin'); browsers.push(admin);
    await visit(admin, 'employees'); await signIn(admin, credentials.username, credentials.password);
    await admin.waitFor(`document.querySelector('h1')?.textContent==='Employees' && !!document.querySelector('.directory-table')`);
    await admin.click('Add employee'); await admin.input('employee-name', 'Mira Patel'); await admin.input('employee-code', 'EMP-DIRECTORY'); await admin.input('employee-email', 'mira.patel@example.invalid');
    await admin.input('employee-department', 'Safety'); await admin.input('employee-designation', 'Safety officer'); await admin.input('employee-plant', 'North plant');
    await admin.screenshot('employees-create.png'); await admin.click('Save and create login');
    await admin.waitFor(`document.querySelector('#new-account-employee')?.selectedOptions[0]?.textContent.includes('Mira Patel')`);
    const employee = ok(await request('employees')).find(e => e.employeeCode === 'EMP-DIRECTORY'); assert.ok(employee);
    await admin.input('new-account-username', 'mira.directory'); await admin.input('temporary-password', temporaryPassword); await admin.input('temporary-confirmation', temporaryPassword); await admin.click('Create account');
    await admin.waitFor(`!document.querySelector('.account-editor') && document.body.innerText.includes('mira.directory')`);
    const member = await mediaBrowser(apiUrl, 'employees-member'); browsers.push(member);
    await visit(member, 'dashboard'); await signIn(member, 'mira.directory', temporaryPassword);
    await member.waitFor(`!!document.querySelector('#current-password')`); await member.input('current-password', temporaryPassword); await member.input('new-password', password); await member.input('confirm-new-password', password); await member.click('Change password');
    await signIn(member, 'mira.directory', password); await member.waitFor(`document.querySelector('h1')?.textContent==='Meeting overview'`);
    assert.equal(await member.evaluate(`!!document.querySelector('nav a[href$="/employees"]')`), false);
    await visit(admin, 'participants?occurrenceId=' + meeting.meetingOccurrenceId);
    await admin.waitFor(`!!document.querySelector('.participant-summary') && !Array.from(document.querySelectorAll('[role="status"]')).some(e=>e.textContent.includes('Loading'))`);
    await admin.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    await admin.click('+ Add participant');
    await choose(admin, '#participant-employee', 'Mira Patel'); await choose(admin, '#participant-role', 'Participant'); await choose(admin, '#participant-invitation', 'Pending'); await admin.click('Save participant');
    await admin.waitFor(`!document.querySelector('#participant-role') && document.body.innerText.includes('Mira Patel')`);
    ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: meeting.meetingOccurrenceId }));
    await visit(member, 'meeting-room/' + meeting.meetingOccurrenceId); await member.click('Join room'); await member.click('Connect camera & mic');
    await member.waitFor(`window.testTracks.length===2 && window.testTracks.every(t=>t.readyState==='live')`);
    await visit(admin, 'employees'); await admin.waitFor(`!!(${directoryRow})`); await rowClick(admin, 'Edit'); await admin.input('employee-phone', '+91 90000 00000'); await admin.click('Save employee');
    await admin.waitFor(`!document.querySelector('.employee-editor') && (${directoryRow}).textContent.includes('+91 90000 00000')`);
    await admin.screenshot('employees-directory.png');
    const directoryClip = await admin.evaluate(`(() => {const r=document.querySelector('.directory-table').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1};})()`);
    const directoryCapture = await admin.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: directoryClip });
    await writeFile('.angular/cache/employees-manual.png', Buffer.from(directoryCapture.data, 'base64'));
    await admin.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await admin.evaluate('document.documentElement.scrollWidth<=window.innerWidth'), true, 'Directory fits mobile'); await admin.screenshot('employees-mobile.png');
    await admin.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    await rowClick(admin, 'Archive'); await admin.click('Confirm archive');
    await admin.waitFor(`!(${directoryRow}) && !document.querySelector('.confirmation-panel')`);
    await member.waitFor(`window.testTracks.length===2 && window.testTracks.every(t=>t.readyState==='ended')`);
    await choose(admin, 'select[aria-label="Employee status"]', 'Archived'); await admin.waitFor(`!!(${directoryRow})`);
    assert.equal(await admin.evaluate(`(${directoryRow}).textContent.includes('Sign-in disabled')`), true); await rowClick(admin, 'Restore'); await admin.click('Confirm restore');
    await admin.waitFor(`!document.querySelector('.confirmation-panel') && (${directoryRow}).textContent.includes('Sign-in disabled')`);
    await rowClick(admin, 'Manage login'); await admin.waitFor(`!!document.querySelector('#account-enabled') && document.querySelector('#account-enabled').selectedOptions[0].textContent==='Disabled'`);
    await choose(admin, '#account-enabled', 'Enabled'); await admin.click('Confirm access change'); await admin.waitFor(`!document.querySelector('.account-editor')`);
    await visit(member, 'login'); await signIn(member, 'mira.directory', password); await member.waitFor(`!!document.querySelector('nav') && !document.querySelector('#username')`);
    await visit(member, 'meeting-room/' + meeting.meetingOccurrenceId); await member.click('Join room'); await member.click('Connect camera & mic');
    await member.waitFor(`window.testTracks.length===2 && window.testTracks.every(t=>t.readyState==='live')`); await member.click('Leave room'); await member.waitFor(`window.testTracks.every(t=>t.readyState==='ended')`);
    const restored = ok(await request('employees/' + employee.employeeId)); assert.equal(restored.isActive, true); assert.equal(restored.accountEnabled, true);
    const attendance = ok(await request('MeetingAttendance/review/' + meeting.meetingOccurrenceId)); assert.equal(attendance.people.find(p => p.employeeId === employee.employeeId).records[0].visits.length, 2);
    for (const browser of browsers) assert.deepEqual(browser.errors, []);
    await copyFile('.angular/cache/employees-manual.png', 'docs/manual-assets/27-employees.png');
    await writeFile('.angular/cache/employees-browser-evidence.json', JSON.stringify({ verifiedAt: new Date().toISOString(), environment: 'Chrome and disposable PostgreSQL/API', checks: ['employee profile creation and editing', 'preselected login provisioning', 'first login password change', 'participant selection and assignment', 'camera and microphone connection with normal employee', 'archive ends media and revokes login', 'restore with disabled account', 'explicit enable and rejoin', 'same identity with two attendance visits', 'desktop and mobile layout'] }, null, 2));
    console.log('Verified employee creation, account onboarding, participant assignment, WebRTC, archive/restore and responsive layout.');
  } catch (error) {
    for (let i = 0; i < browsers.length; i++) { try { await browsers[i].screenshot('employees-failure-' + i + '.png'); console.log(await browsers[i].evaluate('document.body.innerText'), browsers[i].errors); } catch {} }
    throw error;
  } finally { await Promise.allSettled(browsers.map(b => b.close())); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const child = spawn(process.execPath, ['--test', '--test-name-pattern=browser employee workflow', 'scripts/api-contracts.test.mjs'], { windowsHide: true, stdio: 'inherit', env: { ...process.env, CSM_EMPLOYEES_TEST: '1' } });
  const [code] = await once(child, 'exit'); process.exitCode = code ?? 1;
}
