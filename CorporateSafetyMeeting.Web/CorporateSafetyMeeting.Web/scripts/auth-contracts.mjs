import assert from 'node:assert/strict';
import { test } from 'node:test';

export function registerAuthTests({ request, client, authClient, sql, credentials, setupKey }) {
  async function signedIn() {
    const session = authClient(); await session.request('auth/session');
    assert.equal((await session.request('auth/login', credentials)).status, 200);
    return session;
  }
  test('anonymous clients cannot read or modify any workspace controller', async () => {
    const anonymous = authClient();
    for (const path of ['MeetingSeries', 'MeetingSchedule', 'MeetingRecurrence', 'MeetingOccurrence', 'MeetingParticipant',
      'MeetingLookup/employees', 'MeetingType', 'MeetingModeMaster', 'MeetingAgenda', 'MeetingAttendance', 'MeetingMinutes']) {
      assert.equal((await anonymous.request(path)).status, 401, path);
      assert.equal((await anonymous.request(path, {})).status, 401, path);
    }
    assert.equal((await anonymous.request('auth/logout', {})).status, 401);
    assert.equal((await anonymous.request('auth/password', {})).status, 401);
  });
  test('session exposes only public profile data; password is hashed and cookies are HttpOnly', async () => {
    const session = authClient();
    const guest = await session.request('auth/session');
    assert.equal(guest.body.data.user, null); assert.equal(guest.body.data.setupRequired, false);
    const login = await session.request('auth/login', credentials);
    assert.equal(login.status, 200);
    assert.ok(login.headers.getSetCookie().some(cookie => /csm\.session=.*httponly/i.test(cookie) && /samesite=strict/i.test(cookie) && /; secure/i.test(cookie)));
    assert.deepEqual(Object.keys(login.body.data.user).sort(), ['employeeCode', 'employeeId', 'employeeName', 'mustChangePassword', 'role', 'username']);
    assert.equal(login.body.data.user.employeeId, 31);
    const hash = sql('SELECT "PasswordHash" FROM "AppAccount"');
    assert.notEqual(hash, credentials.password); assert.ok(hash.length > 50);
    assert.match(login.headers.get('cache-control'), /no-store/);
    await session.request('auth/logout', {});
  });
  test('setup cannot be repeated and does not reveal the local setup key', async () => {
    const anonymous = authClient(); const session = await anonymous.request('auth/session');
    assert.ok(!JSON.stringify(session.body).includes(setupKey));
    const result = await anonymous.request('auth/setup', { ...credentials, setupKey,
      displayName: 'Another owner', email: 'owner@example.invalid' });
    assert.ok([403, 409].includes(result.status));
    assert.equal(sql('SELECT count(*) FROM "AppAccount"'), '1');
  });
  test('anonymous login and authenticated writes reject missing or invalid CSRF tokens', async () => {
    const guest = authClient(); await guest.request('auth/session');
    assert.equal((await guest.request('auth/login', credentials, 'POST', { csrf: false })).status, 403);
    assert.equal((await request('MeetingSeries', {}, 'POST', { csrf: false })).status, 403);
    assert.equal((await request('MeetingSeries', {}, 'POST', { headers: { 'X-CSRF-TOKEN': 'forged' } })).status, 403);
    assert.equal((await request('auth/logout', {}, 'POST', { csrf: false })).status, 403);
  });
  test('meeting creation and generation ignore spoofed audit identities', async () => {
    const response = await request('MeetingSeries', { title: 'Verified actor', meetingCodePrefix: 'AUTH',
      meetingTypeId: 21, meetingModeId: 11, isRecurring: 'N', isActive: 'Y', createdBy: 32 });
    assert.equal(response.status, 200);
    const id = response.body.data.meetingSeriesId;
    assert.equal(sql(`SELECT "CreatedBy" FROM "MeetingSeries" WHERE "MeetingSeriesId" = ${id}`), '31');
    await request('MeetingSchedule', { meetingSeriesId: id, startDate: '2027-03-01', startTime: '09:00:00',
      endTime: '10:00:00', timeZone: 'Asia/Kolkata', onlineMeetingEnabled: 'Y' });
    assert.equal((await request(`MeetingOccurrence/generate/${id}?createdBy=99999`, {})).status, 200);
    assert.equal(sql(`SELECT "CreatedBy" FROM "MeetingOccurrence" WHERE "MeetingSeriesId" = ${id}`), '31');
  });
  test('logout revokes a copied session cookie immediately', async () => {
    const other = await signedIn(); const copied = other.headers();
    assert.equal((await other.request('auth/logout', {})).status, 200);
    assert.equal((await other.request('MeetingSeries', undefined, 'GET', { headers: copied })).status, 401);
    assert.equal((await request('MeetingSeries')).status, 200, 'Other sessions remain active');
  });
  test('disabled accounts, deleted employees and expired sessions lose access', async () => {
    const other = await signedIn();
    sql('UPDATE "AppAccount" SET "Enabled" = false');
    assert.equal((await other.request('MeetingSeries')).status, 401);
    sql('UPDATE "AppAccount" SET "Enabled" = true');
    await other.request('auth/session'); await other.request('auth/login', credentials);
    sql('UPDATE "Employees" SET "IsDeleted" = \'Y\' WHERE "EmployeeId" = 31');
    assert.equal((await other.request('MeetingLookup/employees')).status, 401);
    sql('UPDATE "Employees" SET "IsDeleted" = \'N\' WHERE "EmployeeId" = 31');
    // Expire only this newly issued session, preserving the primary fixture session.
    await other.request('auth/session'); await other.request('auth/login', credentials);
    sql('UPDATE "AppSession" SET "ExpiresAt" = now() - interval \'1 second\' WHERE "Id" = (SELECT "Id" FROM "AppSession" ORDER BY "ExpiresAt" DESC LIMIT 1)');
    assert.equal((await other.request('MeetingSeries')).status, 401);
  });
  test('five wrong passwords block that device only, without disclosing account existence or locking others out', async () => {
    // The API trusts X-Forwarded-For from loopback (the Angular proxy), so tests can act as separate devices.
    const attacker = { headers: { 'X-Forwarded-For': '198.51.100.7' } }, colleague = { headers: { 'X-Forwarded-For': '198.51.100.8' } };
    const guest = authClient(); await guest.request('auth/session');
    const missing = await guest.request('auth/login', { username: 'nobody', password: 'incorrect-password' }, 'POST', attacker);
    for (let i = 0; i < 5; i++) {
      const result = await guest.request('auth/login', { ...credentials, password: 'incorrect-password' }, 'POST', attacker);
      assert.equal(result.status, 401); assert.equal(result.body.message, missing.body.message);
    }
    const blocked = await guest.request('auth/login', credentials, 'POST', attacker);
    assert.equal(blocked.status, 401, 'the guessing device is refused even with the right password');
    assert.equal(blocked.body.message, missing.body.message);
    assert.equal(sql('SELECT "LockedUntil" IS NULL FROM "AppAccount"'), 't', 'the account itself is not locked');
    const other = authClient(); await other.request('auth/session');
    assert.equal((await other.request('auth/login', credentials, 'POST', colleague)).status, 200, 'another device can still sign in');
    sql('UPDATE "AppAccount" SET "LockedUntil" = NULL, "FailedAttempts" = 0');
  });
  test('sign-in rate limits are counted per device', async () => {
    const flood = authClient(); await flood.request('auth/session');
    const noisy = { headers: { 'X-Forwarded-For': '203.0.113.9' } };
    let limited = false;
    for (let i = 0; i < 61 && !limited; i++) limited = (await flood.request('auth/login', { username: 'flood-' + i, password: 'x' }, 'POST', noisy)).status === 429;
    assert.equal(limited, true, 'the flooding device is rate limited');
    const other = authClient(); await other.request('auth/session');
    assert.equal((await other.request('auth/login', credentials, 'POST', { headers: { 'X-Forwarded-For': '203.0.113.10' } })).status, 200, 'other devices are unaffected');
  });
  test('password changes require the old password and revoke every existing session', async () => {
    const other = await signedIn(); const copied = other.headers();
    const replacement = credentials.password + '-changed';
    assert.equal((await other.request('auth/password', { currentPassword: 'incorrect', newPassword: replacement })).status, 400);
    assert.equal((await other.request('auth/password', { currentPassword: credentials.password, newPassword: 'short' })).status, 400);
    assert.equal((await other.request('auth/password', { currentPassword: credentials.password, newPassword: replacement })).status, 200);
    assert.equal((await other.request('MeetingSeries', undefined, 'GET', { headers: copied })).status, 401);
    assert.equal((await request('MeetingSeries')).status, 401);
    client.reset(); await request('auth/session');
    assert.equal((await request('auth/login', credentials)).status, 401);
    assert.equal((await request('auth/login', { ...credentials, password: replacement })).status, 200);
    assert.equal((await request('auth/password', { currentPassword: replacement, newPassword: credentials.password })).status, 200);
    client.reset(); await request('auth/session'); await request('auth/login', credentials);
  });
}
