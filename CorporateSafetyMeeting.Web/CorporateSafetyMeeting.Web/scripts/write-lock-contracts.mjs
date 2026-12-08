import assert from 'node:assert/strict';
import { test } from 'node:test';

// Ordinary saves take the company-wide locks in shared mode, so they no longer queue behind each other; archiving
// an employee (exclusive) still waits for running saves, and saves still wait while an archive is in progress.
// A second database session holds the lock to stand in for a long-running save or archive.
export function registerWriteLockTests({ request, sql, sqlBackground, createSeries }) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const EMPLOYEES = 78361043, FACILITIES = 78361044;
  async function hold(keys, exclusive, seconds) {
    const fn = exclusive ? 'pg_advisory_xact_lock' : 'pg_advisory_xact_lock_shared';
    const done = sqlBackground(`BEGIN; ${keys.map(k => `SELECT ${fn}(${k});`).join(' ')} SELECT pg_sleep(${seconds}); COMMIT;`);
    const held = () => sql(`SELECT count(*) FROM pg_locks l JOIN pg_database d ON d.oid=l.database WHERE d.datname=current_database()
      AND l.locktype='advisory' AND l.granted AND l.objid IN (${keys.join(',')}) AND l.mode=${exclusive ? "'ExclusiveLock'" : "'ShareLock'"}`);
    for (let i = 0; held() !== String(keys.length); i++) { assert.ok(i < 100, 'the helper session never got its lock'); await new Promise(r => setTimeout(r, 50)); }
    return { done }; // Wrapped: returning the promise itself would make callers wait for the helper to finish.
  }
  const timed = async work => { const start = Date.now(); const result = await work(); return [result, Date.now() - start]; };

  test('write locks: a long-running save no longer holds up other people\'s saves', async () => {
    const { done } = await hold([EMPLOYEES, FACILITIES], false, 4);
    const [series, ms] = await timed(() => createSeries({ title: 'Saved alongside another save' }));
    assert.ok(series.meetingSeriesId > 0);
    assert.ok(ms < 2500, `the save waited ${ms} ms for an unrelated save`);
    await done;
  });

  test('write locks: archiving waits for running saves, and saves wait while an archive runs', async () => {
    const person = ok(await request('employees', { employeeName: 'Lock order employee', employeeCode: 'LOCK-ARCHIVE', email: 'lock-archive@example.invalid' }));
    let { done } = await hold([EMPLOYEES], false, 3);
    const [archived, archiveMs] = await timed(async () => ok(await request('employees/' + person.employeeId + '/archive', { version: person.version })));
    assert.equal(archived.isActive, false);
    assert.ok(archiveMs >= 2000, `the archive did not wait for the running save (${archiveMs} ms)`);
    await done;

    ({ done } = await hold([EMPLOYEES], true, 3));
    const [, saveMs] = await timed(() => createSeries({ title: 'Saved after an archive' }));
    assert.ok(saveMs >= 2000, `the save did not wait for the running archive (${saveMs} ms)`);
    await done;
  });
}
