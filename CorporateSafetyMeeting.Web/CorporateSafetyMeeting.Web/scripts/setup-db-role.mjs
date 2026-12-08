// One-time (repeatable) setup: create the least-privileged "safetymeet_app" database login and store
// both connection strings in the API's .NET user-secrets, outside the source tree.
//   node scripts/setup-db-role.mjs            reuse the stored app password if there is one
//   node scripts/setup-db-role.mjs --rotate   generate a new app password
// Passwords are passed to psql on stdin and are never printed.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { apiRoot, connectionString, parseConnection, readSecrets, userSecretsFile } from './db-connection.mjs';

const secretsFile = userSecretsFile();
if (!secretsFile) throw new Error('Add <UserSecretsId> to CorporateSafetyMeeting.API.csproj first.');
const admin = connectionString('admin');
const a = parseConnection(admin);
const secrets = readSecrets();
const existing = secrets['ConnectionStrings:DefaultConnection'];
const reuse = !process.argv.includes('--rotate') && existing && parseConnection(existing).username === 'safetymeet_app';
const password = reuse ? parseConnection(existing).password : randomBytes(24).toString('base64url');

const root = join(process.env.ProgramFiles ?? 'C:/Program Files', 'PostgreSQL');
const bin = process.env.PG_BIN ?? join(root, readdirSync(root).filter(x => /^\d+$/.test(x)).sort((x, y) => Number(y) - Number(x))[0], 'bin');
const psql = (user, pass, input) => execFileSync(join(bin, process.platform === 'win32' ? 'psql.exe' : 'psql'), ['-X', '-w', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], {
  input, encoding: 'utf8', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 30000,
  env: { ...process.env, PGHOST: a.host, PGPORT: a.port ?? '5432', PGUSER: user, PGPASSWORD: pass, PGDATABASE: a.database, PGCONNECT_TIMEOUT: '5' }
}).trim();

const quoted = password.replaceAll("'", "''");
psql(a.username, a.password, `\\set app_password '${quoted}'\n` + readFileSync(join(apiRoot, 'Database', 'app-role.sql'), 'utf8'));

// Verify: the app login can read data but cannot change the schema.
if (psql('safetymeet_app', password, 'SELECT count(*) >= 0 FROM "MeetingOccurrence";') !== 't') throw new Error('App login cannot read data.');
let blocked = false;
try { psql('safetymeet_app', password, 'CREATE TABLE "PrivilegeProbe"(x int);'); } catch { blocked = true; }
if (!blocked) { psql(a.username, a.password, 'DROP TABLE IF EXISTS "PrivilegeProbe";'); throw new Error('App login unexpectedly has CREATE rights.'); }

const app = `Host=${a.host};Port=${a.port ?? '5432'};Database=${a.database};Username=safetymeet_app;Password=${password}`;
mkdirSync(dirname(secretsFile), { recursive: true });
writeFileSync(secretsFile, JSON.stringify({ ...secrets, 'ConnectionStrings:AdminConnection': admin, 'ConnectionStrings:DefaultConnection': app }, null, 2));
console.log(`App login "safetymeet_app" is ready (${reuse ? 'existing' : 'new'} password; read/write data only, schema changes refused).`);
console.log(`Connection strings stored in user-secrets: ${secretsFile}`);
