import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { apiRoot } from './db-connection.mjs';
import { BASELINE, checksum, updates } from './db-migrate.mjs';

// The test database is built from source (000-baseline.sql + every update), every update is recorded, and the API
// refuses to start against a database that lacks one.
export function registerSchemaTests({ request, sql, probeApiStart }) {
  test('schema: the database is built from source and every update is recorded with its checksum', () => {
    const rows = sql(`SELECT string_agg("Name"||'='||"Checksum", ',' ORDER BY "Name") FROM "SchemaMigration"`).split(',');
    const expected = [BASELINE, ...updates()].map(name => name + '=' + checksum(readFileSync(join(apiRoot, 'Database', name), 'utf8')));
    assert.deepEqual(rows, expected);
    // Built without starter lookup values: only the fixture rows exist, so name lookups stay unambiguous.
    assert.equal(sql(`SELECT count(*) FROM "MeetingStatusMaster" WHERE "StatusName"='Scheduled'`), '1');
  });

  // A second API process is started for this; the shared test API keeps running untouched.
  test('schema: the API refuses to start while an update is missing, and starts once it is recorded', { timeout: 90000 }, async () => {
    const latest = updates().at(-1);
    const saved = sql(`SELECT "Checksum" FROM "SchemaMigration" WHERE "Name"='${latest}'`);
    sql(`DELETE FROM "SchemaMigration" WHERE "Name"='${latest}'`);
    let refused;
    try { refused = await probeApiStart(); }
    finally { sql(`INSERT INTO "SchemaMigration" ("Name","Checksum") VALUES ('${latest}','${saved}')`); }
    assert.equal(refused.started, false);
    assert.ok(refused.output.includes(`missing 1 update(s): ${latest}`), refused.output.slice(-2000));
    assert.match(refused.output, /npm run db:update/);
    assert.equal((await probeApiStart()).started, true);
    assert.ok((await request('auth/session')).body.data.user, 'the running API and its sessions were not affected');
  });
}
