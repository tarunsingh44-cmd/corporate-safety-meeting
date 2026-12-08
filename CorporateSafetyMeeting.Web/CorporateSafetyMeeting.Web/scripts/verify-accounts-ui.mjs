import assert from 'node:assert/strict';

export async function verifyAccountsUi({ appUrl, send, evaluate, waitFor, click, input, select, screenshot, request, credentials, createSeries }) {
  const navigate = path => send('Page.navigate', { url: new URL(path, appUrl).href });
  const temporary = 'Browser-temporary-access-2026!'; const personal = 'Browser-personal-access-2026!';
  const username = 'browser-employee';
  const accountButton = label => evaluate(`(() => {
    const row = Array.from(document.querySelectorAll('tbody tr')).find(row => row.textContent.includes('browser-employee'));
    const button = Array.from(row.querySelectorAll('button')).find(button => button.textContent.trim() === ${JSON.stringify(label)});
    if (!button || button.disabled) throw new Error('Account action unavailable'); button.click();
  })()`);
  const signIn = async (name, password) => {
    await waitFor(`!!document.querySelector('#username')`);
    await input('username', name); await input('password', password); await click('Sign in');
    await waitFor(`!!document.querySelector('.sidebar')`);
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await navigate('accounts'); await waitFor(`document.body.innerText.includes('People with access') && !!document.querySelector('tbody tr')`);
  await click('Add account'); await select('new-account-employee', 33); await input('new-account-username', username);
  await input('temporary-password', temporary); await input('temporary-confirmation', temporary); await click('Create account');
  await waitFor(`!document.querySelector('#temporary-password') && document.body.innerText.includes('browser-employee')`);
  const account = (await request('accounts')).body.data.find(a => a.username === username); assert.ok(account?.mustChangePassword);
  await screenshot('accounts-desktop.png');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  await screenshot('accounts-mobile.png');
  const series = await createSeries({ title: 'Shared host browser meeting', meetingCodePrefix: 'SHAREDUI' });
  const occurrence = await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'SHAREDUI-' + series.meetingSeriesId,
    occurrenceDate: '2027-08-01', scheduledStartDateTime: '2027-08-01T09:00:00', scheduledEndDateTime: '2027-08-01T10:00:00', meetingStatusId: 82 });
  assert.equal(occurrence.status, 200); const id = occurrence.body.data.meetingOccurrenceId;
  assert.equal((await request('MeetingParticipant', { meetingOccurrenceId: id, employeeId: 33, participantRoleId: 91, invitationStatusId: 101, isRequired: 'Y' })).status, 200);
  await click('Sign out'); await signIn(username, temporary);
  await waitFor(`location.pathname.endsWith('/account') && !!document.querySelector('#current-password')`);
  assert.equal(await evaluate('document.querySelectorAll("nav a").length'), 0);
  await input('current-password', temporary); await input('new-password', personal); await input('confirm-new-password', personal); await click('Change password');
  await signIn(username, personal); await navigate('dashboard');
  await waitFor(`document.body.innerText.includes('Shared host browser meeting')`);
  // Employees see their workspace pages (Overview, Inbox, My action items, Chat, Incidents) but no planning or admin pages.
  assert.equal(await evaluate(`!!document.querySelector('nav a[href$="/dashboard"]') && !['/plan-meeting','/meetings','/schedules','/recurrence','/participants','/employees','/accounts','/facilities','/insights'].some(p => document.querySelector('nav a[href$="' + p + '"]'))`), true);
  assert.equal(await evaluate('document.body.innerText.includes("Browser recurrence verification")'), false);
  assert.equal(await evaluate('!!document.querySelector("a[href*=participants]")'), false);
  await navigate('accounts'); await waitFor(`location.pathname.endsWith('/dashboard')`);
  await navigate('meeting-details/' + id); await waitFor(`!!Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Start without joining')`);
  assert.equal(await evaluate('document.body.innerText.includes("Reschedule")'), false);
  assert.equal(await evaluate('document.body.innerText.includes("Manage participants")'), false);
  await click('Start without joining'); await click('Confirm start'); await waitFor(`document.body.innerText.includes('Meeting started successfully.')`);
  await screenshot('shared-host-mobile.png');
  await click('Sign out'); await signIn(credentials.username, credentials.password);
  await navigate('accounts'); await waitFor(`document.body.innerText.includes('browser-employee')`);
  await accountButton('Reset password'); await input('temporary-password', temporary + '-reset'); await input('temporary-confirmation', temporary + '-reset');
  await click('Confirm password reset'); await waitFor(`!document.querySelector('#temporary-password') && document.body.innerText.includes('Password reset')`);
  assert.equal((await request('accounts')).body.data.find(a => a.id === account.id).mustChangePassword, true);
  await accountButton('Edit access'); await select('account-enabled', 'false'); await click('Confirm access change');
  await waitFor(`!document.querySelector('#account-enabled') && document.body.innerText.includes('Disabled')`);
  assert.equal((await request('accounts')).body.data.find(a => a.id === account.id).enabled, false);
}
