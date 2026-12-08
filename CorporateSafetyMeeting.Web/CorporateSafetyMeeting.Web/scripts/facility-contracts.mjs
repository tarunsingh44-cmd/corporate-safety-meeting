import assert from 'node:assert/strict';
import { test } from 'node:test';
import { facilityFixture } from './facility-fixture.mjs';
export function registerFacilityTests(context) {
  const { request, sql, authClient } = context;
  let f;
  test('facilities: configurable hierarchy and admin-only management preserve existing employee fields', async () => {
    f = await facilityFixture(context);
    assert.equal((await f.users[0].request('facilities')).status, 403);
    assert.equal((await authClient().request('facilities')).status, 401);
    assert.equal(
      (await request('facilities/types', { name: 'Duplicate', code: 'org9200' })).status,
      409,
    );
    const p = await f.page();
    assert.equal(p.facilities.find((x) => x.id === f.team.id).parentId, f.site.id);
    assert.equal(sql('SELECT "Plant" FROM "Employees" WHERE "EmployeeId"=9201'), 'North Plant');
  });
  test('facilities: stale edits, cycles and inactive parents are rejected without partial writes', async () => {
    let p = await f.page();
    assert.equal(
      (
        await request(
          'facilities/' + f.root.id,
          { ...f.root, parentId: f.team.id, structureVersion: p.structureVersion },
          'PUT',
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          'facilities/' + f.team.id,
          { ...f.team, name: 'Changed', structureVersion: p.structureVersion - 1 },
          'PUT',
        )
      ).status,
      409,
    );
    const r = f.ok(
      await request(
        'facilities/' + f.team.id,
        { ...f.team, name: 'Packaging', structureVersion: p.structureVersion },
        'PUT',
      ),
    );
    f.team = r;
    p = await f.page();
    assert.equal(
      (
        await request(
          'facilities/' + f.team.id,
          { ...f.team, version: 1, structureVersion: p.structureVersion },
          'PUT',
        )
      ).status,
      409,
    );
    const impact = f.ok(await request('facilities/' + f.site.id + '/impact'));
    assert.equal(impact.facilities.length, 3);
    f.ok(
      await request('facilities/' + f.site.id + '/status', {
        version: f.site.version,
        active: false,
        structureVersion: impact.structureVersion,
      }),
    );
    assert.equal(
      (
        await request('facilities', {
          name: 'Child',
          code: 'INVALID-PARENT',
          typeId: f.types[2].id,
          parentId: f.team.id,
          structureVersion: (await f.page()).structureVersion,
        })
      ).status,
      400,
    );
    for (const id of [f.site.id, f.team.id, f.other.id]) {
      p = await f.page();
      const node = p.facilities.find((x) => x.id === id);
      f.ok(
        await request('facilities/' + id + '/status', {
          version: node.version,
          active: true,
          structureVersion: p.structureVersion,
        }),
      );
    }
  });
  test('facilities: reviewed text mapping rejects stale and ambiguous data and retains legacy fields', async () => {
    let preview = f.ok(await request('facilities/mapping'));
    const rows = preview.rows.filter((x) => [9201, 9202].includes(x.employeeId));
    assert.ok(rows.every((r) => r.matches.length === 1));
    const body = {
      structureVersion: preview.structureVersion,
      rows: rows.map((r) => ({
        employeeId: r.employeeId,
        sourceVersion: r.sourceVersion,
        facilityId: r.matches[0].id,
      })),
    };
    sql('UPDATE "Employees" SET "Designation"=\'Updated\' WHERE "EmployeeId"=9201');
    assert.equal((await request('facilities/mapping', body)).status, 409);
    assert.equal(
      sql('SELECT count(*) FROM "EmployeeFacilityAssignment" WHERE "EmployeeId" IN (9201,9202)'),
      '0',
    );
    preview = f.ok(await request('facilities/mapping'));
    body.structureVersion = preview.structureVersion;
    body.rows = preview.rows
      .filter((x) => [9201, 9202].includes(x.employeeId))
      .map((r) => ({
        employeeId: r.employeeId,
        sourceVersion: r.sourceVersion,
        facilityId: r.matches[0].id,
      }));
    assert.equal(f.ok(await request('facilities/mapping', body)), 2);
    assert.equal(sql('SELECT "Department" FROM "Employees" WHERE "EmployeeId"=9201'), 'Packaging');
    await f.node('DUP-MAINT', 'Maintenance', f.types[2].id, f.site.id);
    preview = f.ok(await request('facilities/mapping'));
    const ambiguous = preview.rows.find((r) => r.employeeId === 9203);
    assert.equal(ambiguous.status, 'Ambiguous');
    assert.equal(
      (
        await request('facilities/mapping', {
          structureVersion: preview.structureVersion,
          rows: [
            { employeeId: 9203, sourceVersion: ambiguous.sourceVersion, facilityId: f.other.id },
          ],
        })
      ).status,
      409,
    );
  });
  test('facilities: primary assignments, removal and role versions maintain auditable changes', async () => {
    await f.assign(9201, f.other.id, true);
    let p = await f.page();
    assert.equal(p.assignments.filter((a) => a.employeeId === 9201 && a.isPrimary).length, 1);
    assert.equal(
      (
        await request('facilities/assignments', {
          employeeId: 9201,
          facilityId: f.other.id,
          structureVersion: p.structureVersion,
        })
      ).status,
      409,
    );
    const assignment = p.assignments.find(
      (a) => a.employeeId === 9201 && a.facilityId === f.other.id,
    );
    f.ok(
      await request('facilities/assignments/' + assignment.id + '/remove', {
        version: assignment.version,
      }),
    );
    assert.equal(
      sql('SELECT "Active" FROM "EmployeeFacilityAssignment" WHERE "Id"=' + assignment.id),
      'f',
    );
    assert.equal(
      (await request('facilities/roles', { name: 'Invalid role', permissions: ['unknown'] }))
        .status,
      400,
    );
    const role = await f.role('Team role', ['read', 'send']);
    const grant = f.ok(
      await request('facilities/grants', {
        employeeId: 9201,
        facilityId: f.team.id,
        roleId: role.id,
      }),
    );
    f.ok(await request('facilities/grants/' + grant.id + '/revoke', { version: grant.version }));
    assert.equal(
      (await request('facilities/grants/' + grant.id + '/revoke', { version: grant.version }))
        .status,
      409,
    );
    assert.ok(
      f.ok(await request('facilities/history')).some((a) => a.action === 'ReviewedMappingApplied'),
    );
  });
}
