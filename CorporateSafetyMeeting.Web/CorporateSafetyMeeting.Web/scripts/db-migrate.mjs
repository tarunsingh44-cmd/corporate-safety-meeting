// Brings a PostgreSQL database up to date with the API's Database/*.sql files and records every update it
// applies in "SchemaMigration", so anyone can see which updates a database has (and the API can refuse to
// start against a database that is missing one).
//
//  * A brand-new, empty database gets 000-baseline.sql (the original schema), then optionally
//    000-reference-data.sql (starter lookup values), then every numbered update.
//  * An existing database is never rebuilt: the baseline is recorded as present and only updates that
//    are not yet recorded (or whose file changed since) are applied. Updates are written to be re-runnable.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { apiRoot } from './db-connection.mjs';

export const BASELINE = '000-baseline.sql';
export const REFERENCE_DATA = '000-reference-data.sql';
const folder = join(apiRoot, 'Database');
const read = name => readFileSync(join(folder, name), 'utf8');
// Line endings are normalized so a checkout with CRLF and one with LF give the same checksum.
export const checksum = text => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
export const updates = () => readdirSync(folder).filter(name => /^\d{3}-[a-z0-9-]+\.sql$/.test(name) && !name.startsWith('000-')).sort();

const LEDGER = `CREATE TABLE IF NOT EXISTS public."SchemaMigration" (
  "Name" varchar(200) PRIMARY KEY,
  "Checksum" char(64) NOT NULL,
  "AppliedOn" timestamptz NOT NULL DEFAULT now(),
  "AppliedBy" text NOT NULL DEFAULT current_user,
  "Note" varchar(200)
);`;
const record = (name, sum, note) => `INSERT INTO public."SchemaMigration" ("Name","Checksum","Note") VALUES ('${name}','${sum}',${note ? `'${note}'` : 'NULL'})
  ON CONFLICT ("Name") DO UPDATE SET "Checksum"=EXCLUDED."Checksum","AppliedOn"=now(),"AppliedBy"=current_user,"Note"=EXCLUDED."Note";`;

// psql(input, singleTransaction) must run the SQL on the target database and return its trimmed stdout (-A -t).
export function migrate(psql, { referenceData = true, log = console.log } = {}) {
  psql(LEDGER, true);
  const done = new Map(psql(`SELECT "Name"||'|'||"Checksum" FROM public."SchemaMigration"`, true).split(/\r?\n/).filter(Boolean).map(line => line.split('|')));
  const fresh = psql(`SELECT to_regclass('public."MeetingSeries"') IS NULL`, true) === 't';
  const result = { created: false, applied: [], changed: [], unchanged: 0 };
  if (fresh) {
    for (const name of referenceData ? [BASELINE, REFERENCE_DATA] : [BASELINE]) {
      const text = read(name);
      psql(text + '\n' + record(name, checksum(text), name === BASELINE ? 'new database' : null), true);
      result.applied.push(name);
    }
    result.created = true;
  } else if (!done.has(BASELINE)) {
    psql(record(BASELINE, checksum(read(BASELINE)), 'existing database'), true);
  }
  for (const name of updates()) {
    const text = read(name), sum = checksum(text);
    if (done.get(name) === sum) { result.unchanged++; continue; }
    // Each update file contains its own BEGIN/COMMIT. It is recorded only after it succeeds.
    psql(text, false);
    psql(record(name, sum, done.has(name) ? 'file changed; re-applied' : null), true);
    (done.has(name) ? result.changed : result.applied).push(name);
  }
  log?.(summary(result));
  return result;
}

export function summary({ created, applied, changed, unchanged }) {
  const parts = [];
  if (created) parts.push('Created the SafetyMeet schema in an empty database.');
  parts.push(applied.length ? `Applied ${applied.length} update(s): ${applied.join(', ')}.` : 'No new updates to apply.');
  if (changed.length) parts.push(`Re-applied ${changed.length} changed update(s): ${changed.join(', ')}.`);
  if (unchanged) parts.push(`${unchanged} update(s) were already recorded.`);
  return parts.join(' ');
}
