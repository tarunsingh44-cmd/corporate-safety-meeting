import assert from 'node:assert/strict';
export async function facilityFixture(context, base = 9200) {
  const { request, sql, authClient } = context;
  const ok = (r) => {
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.data;
  };
  const page = async () => ok(await request('facilities'));
  const type = async (code, name) => ok(await request('facilities/types', { code, name }));
  const a = await type('ORG' + base, 'Organization'),
    b = await type('SITE' + base, 'Site'),
    d = await type('TEAM' + base, 'Team');
  const node = async (code, name, typeId, parentId = null) =>
    ok(
      await request('facilities', {
        code,
        name,
        typeId,
        parentId,
        structureVersion: (await page()).structureVersion,
      }),
    );
  const root = await node('ORG-' + base, 'Training company', a.id),
    site = await node('SITE-' + base, 'North Plant', b.id, root.id),
    team = await node('TEAM-' + base, 'Packaging', d.id, site.id),
    other = await node('OTHER-' + base, 'Maintenance', d.id, site.id);
  const password = 'Synthetic-facility-password-2026!',
    users = [];
  for (const [offset, name, dept] of [
    [1, 'Mira Facility', 'Packaging'],
    [2, 'Daniel Facility', 'Packaging'],
    [3, 'Ravi Other', 'Maintenance'],
  ]) {
    const id = base + offset;
    sql(
      `INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","Plant","Department","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (${id},'${name}','FAC${id}','facility${id}@example.invalid','North Plant','${dept}','N')`,
    );
    ok(
      await request('accounts', {
        employeeId: id,
        username: 'facility-' + id,
        role: 'Employee',
        temporaryPassword: password,
      }),
    );
    sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
    const c = authClient();
    ok(await c.request('auth/session'));
    ok(await c.request('auth/login', { username: 'facility-' + id, password }));
    users.push(c);
  }
  const assign = async (employeeId, facilityId, isPrimary = true) =>
    ok(
      await request('facilities/assignments', {
        employeeId,
        facilityId,
        isPrimary,
        structureVersion: (await page()).structureVersion,
      }),
    );
  const role = async (name, permissions, rank = 0) =>
    ok(await request('facilities/roles', { name: name + ' ' + base, permissions, rank }));
  return {
    ...context,
    base,
    ok,
    page,
    type,
    node,
    assign,
    role,
    root,
    site,
    team,
    other,
    types: [a, b, d],
    users,
    password,
  };
}

export const CHAT_TEST_IMAGE =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQqQj4DwADXAHc+QVhsgAAAABJRU5ErkJggg==';
