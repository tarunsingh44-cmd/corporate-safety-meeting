// Database updates for the API (npm run db:update / db:create / db:status). Schema changes only: meeting and
// employee records are never read or changed, except that a brand-new database receives starter lookup values.
//   node scripts/initialize-auth.mjs                     apply missing updates to the configured database
//   node scripts/initialize-auth.mjs --create            create the database first if it does not exist, then build it
//   node scripts/initialize-auth.mjs --status            list recorded and missing updates without changing anything
//   --database <name>                                    target another database on the same server
//   --no-reference-data                                  leave lookup tables empty when building a new database
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { apiRoot, connectionString, parseConnection } from './db-connection.mjs';
import { BASELINE, checksum, migrate, updates } from './db-migrate.mjs';

// Migrations change the schema, so they run with the owner connection, not the API's read/write login.
const connection = parseConnection(connectionString('admin'));
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const database = option('--database') ?? connection.database;
if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(database)) throw new Error('Use a database name made of letters, digits and underscores.');
const root = join(process.env.ProgramFiles ?? 'C:/Program Files', 'PostgreSQL');
const bin = process.env.PG_BIN ?? join(root, readdirSync(root).filter(x => /^\d+$/.test(x)).sort((a, b) => Number(b) - Number(a))[0], 'bin');
const run = (db, input, single) => execFileSync(join(bin, process.platform === 'win32' ? 'psql.exe' : 'psql'),
  ['-X', '-w', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', ...(single ? ['-1'] : [])], {
    input, encoding: 'utf8', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 120000,
    env: { ...process.env, PGHOST: connection.host, PGPORT: connection.port ?? '5432', PGUSER: connection.username,
      PGPASSWORD: connection.password, PGDATABASE: db, PGCONNECT_TIMEOUT: '5' }
  }).trim();

try {
  if (args.includes('--status')) {
    const ledger = run(database, `SELECT CASE WHEN to_regclass('public."SchemaMigration"') IS NULL THEN '' ELSE (SELECT string_agg("Name"||'|'||"Checksum"||'|'||to_char("AppliedOn",'YYYY-MM-DD HH24:MI'),E'\\n' ORDER BY "Name") FROM public."SchemaMigration") END`);
    const done = new Map(ledger.split(/\r?\n/).filter(Boolean).map(line => { const [n, c, on] = line.split('|'); return [n, { c, on }]; }));
    if (!done.size) console.log(`${database}: no updates recorded yet. Run "npm run db:update" to record and apply them.`);
    for (const name of [BASELINE, ...updates()]) {
      const row = done.get(name);
      const state = !row ? 'MISSING' : row.c !== checksum(readFileSync(join(apiRoot, 'Database', name), 'utf8')) ? 'CHANGED since ' + row.on : 'applied ' + row.on;
      console.log(`${name.padEnd(36)} ${state}`);
    }
  } else {
    if (args.includes('--create') && run('postgres', `SELECT 1 FROM pg_database WHERE datname='${database}'`) !== '1') {
      run('postgres', `CREATE DATABASE "${database}"`);
      console.log(`Created database ${database}.`);
    }
    const result = migrate((input, single) => run(database, input, single), { referenceData: !args.includes('--no-reference-data') });
    if (result.created) console.log('Next for a new database: run "node scripts/setup-db-role.mjs" to give the API its least-privileged login.');
  }
} catch (error) {
  // psql's own message names the failing statement; connection passwords are never part of it.
  console.error('Database update failed. ' + (String(error.stderr ?? error.message ?? '').trim().split(/\r?\n/).slice(0, 3).join(' ') || 'Check the database configuration and PostgreSQL availability.'));
  process.exitCode = 1;
}
