import assert from 'node:assert/strict';
import { test } from 'node:test';

export function registerSetupTests({ request, sql, setupKey, credentials }) {
  test('first-run administrator setup validates credentials, creates an employee and permits only one owner',
    { skip: process.env.CSM_TEST_BOOTSTRAP !== '1' }, async () => {
      const initial = (await request('auth/session')).body.data;
      assert.equal(initial.setupRequired, true); assert.equal(initial.setupAvailable, true); assert.equal(initial.user, null);
      assert.equal((await request('MeetingLookup/employees')).status, 401);
      const employeesBefore = Number(sql('SELECT count(*) FROM "Employees"'));
      const body = { ...credentials, setupKey, displayName: 'Personal project owner', email: 'personal@example.invalid' };
      assert.equal((await request('auth/setup', { ...body, setupKey: 'wrong-key' })).status, 403);
      assert.equal((await request('auth/setup', body, 'POST', { csrf: false })).status, 403);
      assert.equal((await request('auth/setup', { ...body, password: 'short' })).status, 400);
      assert.equal((await request('auth/setup', { ...body, username: 'invalid space' })).status, 400);
      assert.equal((await request('auth/setup', { ...body, employeeCode: 'CONTRACT32' })).status, 400);
      assert.equal((await request('auth/setup', { ...body, employeeCode: 'NOT-AN-EMPLOYEE' })).status, 400);
      assert.equal(sql('SELECT count(*) FROM "AppAccount"'), '0');
      assert.equal(Number(sql('SELECT count(*) FROM "Employees"')), employeesBefore);
      const results = await Promise.all([request('auth/setup', body), request('auth/setup', body)]);
      assert.equal(results.filter(result => result.status === 200).length, 1);
      assert.ok(results.some(result => [403, 409].includes(result.status)));
      assert.equal(sql('SELECT count(*) FROM "AppAccount"'), '1');
      assert.equal(Number(sql('SELECT count(*) FROM "Employees"')), employeesBefore + 1);
      assert.equal((await request('MeetingSeries')).status, 401, 'Setup alone does not authenticate');
      const login = await request('auth/login', credentials);
      assert.equal(login.status, 200); assert.equal(login.body.data.user.employeeName, body.displayName);
      assert.match(login.body.data.user.employeeCode, /^APP-/);
      assert.equal((await request('MeetingSeries')).status, 200);
      assert.equal((await request('auth/session')).body.data.setupRequired, false);
      assert.ok([403, 409].includes((await request('auth/setup', body)).status));
    });
}
