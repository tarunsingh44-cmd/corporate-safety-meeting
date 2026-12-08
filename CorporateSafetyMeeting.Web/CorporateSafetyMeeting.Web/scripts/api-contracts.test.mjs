import {registerChatRetentionTests} from './chat-retention-contracts.mjs';
import {registerIncidentTests} from './incident-contracts.mjs';
import {registerPlannerTests} from './planner-contracts.mjs';
import {registerRollCallTests} from './roll-call-contracts.mjs';
import {registerRestoreTests} from './restore-contracts.mjs';
import {registerClockTests} from './clock-contracts.mjs';
import {migrate} from './db-migrate.mjs';
import {registerSchemaTests} from './schema-contracts.mjs';
import {registerWriteLockTests} from './write-lock-contracts.mjs';
import {registerOverviewTests} from './overview-contracts.mjs';
import {registerIncidentFollowUpTests} from './incident-follow-up-contracts.mjs';
import {connectionString as adminConnectionString, parseConnection} from './db-connection.mjs';
import {registerChatGroupTests} from './chat-group-contracts.mjs';
import {registerDocumentScannerTests} from './document-scanner-contracts.mjs';
import {registerChatDocumentTests} from './chat-document-contracts.mjs';
import {registerChatNotificationTests} from './chat-notifications-contracts.mjs';
import {registerChatActivityTests} from './chat-activity-contracts.mjs';
import {registerFacilityIntegrationTests} from './facility-integration-contracts.mjs';
import {registerFacilityTests} from './facility-contracts.mjs';
import {registerFacilityChatTests} from './facility-chat-contracts.mjs';
import {registerEmailTests} from './email-contracts.mjs';
import {registerGuestTests} from './guest-contracts.mjs';
import {registerInsightsTests} from './insights-contracts.mjs';
import { registerMeetingReportTests } from './meeting-report-contracts.mjs';
// Real HTTP + PostgreSQL contract tests. Only the schema is read from the application database.
// All fixture writes use a uniquely named disposable database, removed in the after hook.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { authClient, isolatedFetch } from './auth-client.mjs';
import { registerAuthTests } from './auth-contracts.mjs';
import { registerSetupTests } from './auth-setup-contracts.mjs';
import { before, after, test } from 'node:test';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerRecurrenceTests } from './recurrence-contracts.mjs';
import { registerParticipantTests } from './participant-contracts.mjs';
import { registerRoomTests } from './room-contracts.mjs';
import { registerMediaTests } from './media-contracts.mjs';
import { registerAccountsTests } from './accounts-contracts.mjs';
import { registerLifecycleTests } from './lifecycle-contracts.mjs';
import { registerAttendanceReportTests } from './attendance-report-contracts.mjs';
import { registerAttendanceCorrectionTests } from './attendance-corrections-contracts.mjs';
import { registerAttendanceReviewTests } from './attendance-review-contracts.mjs';
import { registerEmployeeTests } from './employees-contracts.mjs';
import { registerAgendaProgressTests } from './agenda-progress-contracts.mjs';
import { registerAgendaTests } from './agenda-contracts.mjs';
import { registerMinutesTests } from './minutes-contracts.mjs';
import { registerActionTests } from './actions-contracts.mjs';
import { registerAutomaticReminderTests } from './automatic-reminders-contracts.mjs';
import { registerInvitationTests } from './invitations-contracts.mjs';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiRoot = resolve(webRoot, '../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API');
// Owner connection (user-secrets AdminConnection): needed to read the schema and create/drop the disposable database.
const sourceConnection = process.env.CSM_TEST_SOURCE_CONNECTION ?? adminConnectionString('admin');
const connection = Object.fromEntries(sourceConnection.split(';').filter(Boolean).map(part => {
  const index = part.indexOf('=');
  return [part.slice(0, index).trim().toLowerCase(), part.slice(index + 1).trim()];
}));
const database = `csm_contract_test_${process.pid}_${Date.now()}`;
assert.match(database, /^csm_contract_test_\d+_\d+$/);
assert.notEqual(database, connection.database);
const postgresRoot = join(process.env.ProgramFiles ?? 'C:/Program Files', 'PostgreSQL');
const pgBin = process.env.PG_BIN ?? join(postgresRoot,
  readdirSync(postgresRoot).filter(name => /^\d+$/.test(name)).sort((a, b) => Number(b) - Number(a))[0], 'bin');
const pgEnv = {
  ...process.env, PGHOST: connection.host, PGPORT: connection.port ?? '5432',
  PGUSER: connection.username, PGPASSWORD: connection.password, PGCONNECT_TIMEOUT: '5'
};
delete pgEnv.PGOPTIONS;
let createdDatabase = false;
let apiProcess;
let startTestApi;
let testApiEnv;
let apiUrl;
let serverLog = '';
const setupKey = randomBytes(32).toString('hex');
const testTurnSecret = randomBytes(32).toString('hex');
const relayUrl = process.env.CSM_TURN_RELAY_URL;
if (relayUrl) {
  assert.match(relayUrl, /^turn:127\.0\.0\.1:\d+\?transport=(udp|tcp)$/);
  assert.ok(process.env.CSM_TURN_RELAY_SECRET?.length >= 32, 'Local relay testing needs its ephemeral secret');
}
const emailDirectory = join(webRoot,'.angular/cache/email-contract-'+process.pid);
const credentials = { username: 'contract-admin', password: 'Synthetic-test-password-2026!' };
const client = authClient(() => apiUrl);
// Most fixtures use far-past or far-future dates, so the default test API turns off the clock rules
// (start window, skipping past dates, automatic end, rolling recurrence). clock-contracts.mjs restarts
// the API with CSM_REAL_CLOCK=1 to test them with production settings.
const clockSettings = () => process.env.CSM_REAL_CLOCK === '1' ? { Meetings__ClockPollSeconds: '1' }
  : { Meetings__EnforceStartWindow: 'false', Meetings__SkipPastOccurrences: 'false', Meetings__AutoEndAfterHours: '0', Meetings__ExtendRecurringSeries: 'false', Meetings__OverdueNotices: 'false' };
// Starts a second API process on the test database (the main one keeps running) and reports whether it came up:
// { started, output }. A started probe is stopped straight away.
async function probeApiStart() {
  const child = spawn('dotnet', apiProcess.spawnargs.slice(1), { cwd: apiRoot, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: testApiEnv });
  let output = '';
  const started = await new Promise(resolveProbe => {
    const timer = setTimeout(() => resolveProbe(false), 30000);
    const read = chunk => { output += chunk; if (/Now listening on:/.test(output)) { clearTimeout(timer); resolveProbe(true); } };
    child.stdout.on('data', read); child.stderr.on('data', read);
    child.once('close', () => { clearTimeout(timer); resolveProbe(false); }); // 'close': output fully read.
  });
  if (child.exitCode === null) { const exited = once(child, 'exit'); child.kill(); await exited; }
  return { started, output };
}
async function restartApi() { const exited = once(apiProcess, 'exit'); apiProcess.kill(); await exited; await startTestApi(); }
const request = client.request;

function pg(program, args, input, databaseName = database) {
  return execFileSync(join(pgBin, `${program}${process.platform === 'win32' ? '.exe' : ''}`), args, {
    env: { ...pgEnv, PGDATABASE: databaseName }, input, encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024, timeout: 30000, windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  }).trim();
}
function sql(command, databaseName = database) {
  return pg('psql', ['-X', '-w', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], command, databaseName);
}
// Runs SQL in its own session without waiting, e.g. to hold a lock while the API works; resolves when psql exits.
function sqlBackground(command) {
  const child = spawn(join(pgBin, `psql${process.platform === 'win32' ? '.exe' : ''}`), ['-X', '-w', '-q', '-v', 'ON_ERROR_STOP=1'], {
    env: { ...pgEnv, PGDATABASE: database }, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let errors = ''; child.stderr.on('data', chunk => { errors += chunk; });
  child.stdin.end(command);
  return once(child, 'exit').then(([code]) => { if (code !== 0) throw new Error('Background SQL failed: ' + errors); });
}
function invalid(result, expectedMessage) {
  assert.equal(result.status, 400, JSON.stringify(result.body));
  assert.equal(result.body.success, false);
  assert.equal(result.body.data, null);
  assert.ok(Array.isArray(result.body.errors) && result.body.errors.length > 0);
  assert.ok(result.body.message.length > 0);
  assert.ok(Number.isFinite(Date.parse(result.body.timestamp)));
  if (expectedMessage) assert.match(result.body.message, expectedMessage);
}
const seriesBody = overrides => ({
  meetingCodePrefix: 'CONTRACT', title: 'Contract test series', meetingTypeId: 21,
  meetingModeId: 11, isRecurring: 'N', isActive: 'Y', createdBy: 31, ...overrides
});
const scheduleBody = overrides => ({
  meetingSeriesId: 51, startDate: '2026-11-02', startTime: '09:00:00', endTime: '10:00:00',
  timeZone: 'Asia/Kolkata', physicalLocation: null, onlineMeetingEnabled: 'Y', ...overrides
});
async function createSeries(overrides) {
  const result = await request('MeetingSeries', seriesBody(overrides));
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body.data;
}
async function createSchedule(overrides) {
  const result = await request('MeetingSchedule', scheduleBody(overrides));
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body.data;
}

before(async () => {
  const artifacts = join(webRoot, '.angular/api-validation', String(process.pid)).replaceAll('\\', '/');
  execFileSync('dotnet', ['build', '--no-restore', '--no-dependencies',
    `-p:BaseOutputPath=${artifacts}/bin/`, `-p:IntermediateOutputPath=${artifacts}/obj/`], {
    cwd: apiRoot, encoding: 'utf8', windowsHide: true, stdio: 'pipe', timeout: 60000
  });
  sql(`CREATE DATABASE "${database}" TEMPLATE template0;`, 'postgres');
  createdDatabase = true;
  sql(`ALTER DATABASE "${database}" SET timezone TO 'America/New_York';`, 'postgres');
  // Built from source exactly as `npm run db:create` builds a new database (without starter lookup values:
  // the fixtures below insert their own), so the tests never depend on the live database's schema.
  migrate((input, single) => pg('psql', ['-X', '-w', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', ...(single ? ['-1'] : [])], input), { referenceData: false, log: null });
  sql(`
    INSERT INTO "Employees" ("EmployeeId", "EmployeeName", "EmployeeCode", "Email", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (31, 'Test employee', 'CONTRACT31', 'contract31@example.invalid', 'N'),
             (32, 'Deleted employee', 'CONTRACT32', 'contract32@example.invalid', 'Y'),
             (33, 'Test organizer', 'CONTRACT33', 'contract33@example.invalid', 'N');
    INSERT INTO "ParticipantRoleMaster" ("ParticipantRoleId", "RoleName", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (91, 'Host', 'N'), (92, 'Participant', 'N'), (93, 'Retired role', 'Y');
    INSERT INTO "InvitationStatusMaster" ("InvitationStatusId", "StatusName", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (101, 'Pending', 'N'), (102, 'Accepted', 'N'), (103, 'Retired invitation', 'Y');
    INSERT INTO "AttendanceStatusMaster" ("AttendanceStatusId", "StatusName", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (111, 'Present', 'N'), (112, 'Absent', 'N'), (113, 'Retired attendance', 'Y');
    INSERT INTO "MeetingType" ("MeetingTypeId", "MeetingTypeName", "IsRecurringAllowed", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (21, 'Recurring allowed', 'Y', 'N'), (22, 'Once only', 'N', 'N'), (23, 'Deleted type', 'Y', 'Y');
    INSERT INTO "MeetingModeMaster" ("MeetingModeId", "MeetingModeName", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (11, 'Online', 'N'), (12, 'Physical', 'N'), (13, 'Hybrid', 'N'), (14, 'Deleted mode', 'Y');
    INSERT INTO "RecurrenceFrequencyMaster" ("RecurrenceFrequencyId", "FrequencyName", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (71, 'Daily', 'N'), (72, 'Weekly', 'N'), (73, 'Monthly', 'N'), (74, 'Quarterly', 'N'),
             (75, 'Yearly', 'N'), (76, 'Deleted frequency', 'Y'), (77, 'Unsupported frequency', 'N');
    INSERT INTO "MeetingStatusMaster" ("MeetingStatusId", "StatusName", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (81, 'Draft', 'N'), (82, 'Scheduled', 'N'), (83, 'Active', 'N'), (84, 'Completed', 'N'),
             (85, 'Cancelled', 'N'), (86, 'Closed', 'N');
    INSERT INTO "MeetingTemplate" ("MeetingTemplateId", "MeetingTypeId", "TemplateName", "DefaultDurationMinutes", "IsActive", "IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (41, 21, 'Safety template', 60, 'Y', 'N'), (42, 22, 'Incident template', 60, 'Y', 'N'),
             (43, 21, 'Inactive template', 60, 'N', 'N'), (44, 21, 'Deleted template', 60, 'Y', 'Y');
    INSERT INTO "MeetingSeries" ("MeetingSeriesId", "MeetingCodePrefix", "Title", "MeetingTypeId", "MeetingModeId", "IsRecurring", "IsActive", "CreatedBy") OVERRIDING SYSTEM VALUE
      VALUES (51, 'ONLINE', 'Online series', 21, 11, 'N', 'Y', 31),
             (52, 'PHYSICAL', 'Physical series', 21, 12, 'N', 'Y', 31),
             (53, 'HYBRID', 'Hybrid series', 21, 13, 'N', 'Y', 31),
             (54, 'INACTIVE', 'Inactive series', 21, 11, 'N', 'N', 31),
             (55, 'BADMODE', 'Deleted mode series', 21, 14, 'N', 'Y', 31);
    SELECT setval(pg_get_serial_sequence('"MeetingSeries"', 'MeetingSeriesId'), 1000);
  `);
  // Run the API as the least-privileged safetymeet_app login (as in real use), so a missing grant fails here.
  // Fixtures still use the owner via sql(). Set CSM_TEST_AS_OWNER=1 to run the API as the owner instead.
  let apiConnection = sourceConnection;
  const appLogin = (() => { try { return parseConnection(adminConnectionString('app')); } catch { return null; } })();
  if (process.env.CSM_TEST_AS_OWNER !== '1' && appLogin?.username === 'safetymeet_app') {
    sql(`\\set app_password '${appLogin.password.replaceAll("'", "''")}'\n` + readFileSync(join(apiRoot, 'Database', 'app-role.sql'), 'utf8'));
    apiConnection = sourceConnection.replace(/(^|;)\s*Username\s*=[^;]*/i, '$1Username=safetymeet_app').replace(/(^|;)\s*Password\s*=[^;]*/i, `$1Password=${appLogin.password}`);
  }
  const testConnection = apiConnection.replace(/(^|;)\s*Database\s*=[^;]*/i, `$1Database=${database}`);
  assert.ok(testConnection.includes(`Database=${database}`));
  startTestApi = async () => {
  serverLog = '';
  apiProcess = spawn('dotnet', [join(artifacts, 'bin/Debug/net8.0/CorporateSafetyMeeting.API.dll'),
    '--urls', 'https://127.0.0.1:0'], {
    cwd: apiRoot, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: testApiEnv = { ...process.env, ...(process.env.CSM_EMAIL_TEST==='1'? { Email__Mode:process.env.CSM_TEST_MAIL_MODE??'Pickup', Email__PickupDirectory:emailDirectory, Email__Host:'127.0.0.1', Email__Port:process.env.CSM_TEST_MAIL_PORT??'2525', Email__EnableSsl:'false', Email__FromAddress:'safetymeet@example.invalid' }:{}), FacilityChat__StorageDirectory:join(webRoot,'.angular','cache','facility-images-'+process.pid), DataProtection__KeysDirectory:join(webRoot,'.angular','cache','data-protection-'+process.pid), Reminders__PollSeconds:'1', ...clockSettings(), ASPNETCORE_ENVIRONMENT: 'Production', Authentication__SetupKey: setupKey, ConnectionStrings__DefaultConnection: testConnection,
      ...(process.env.CSM_PROXY_TEST === '1' ? { Room__AllowedOrigins__2: process.env.CSM_PROXY_ORIGIN } : {}),
      ...(process.env.CSM_TEST_TURN === '1' ? { WebRtc__TurnUrls__0: 'turn:relay.example.invalid:3478?transport=udp', WebRtc__TurnSharedSecret: testTurnSecret, WebRtc__IceTransportPolicy: 'relay' } : {}),
      ...(relayUrl ? { WebRtc__TurnUrls__0: relayUrl, WebRtc__TurnSharedSecret: process.env.CSM_TURN_RELAY_SECRET, WebRtc__IceTransportPolicy: 'relay' } : {}),
      Logging__LogLevel__Default: 'Warning', Logging__LogLevel__Microsoft: 'Warning',
      'Logging__LogLevel__Microsoft.Hosting.Lifetime': 'Information' }
  });
  await new Promise((resolveReady, reject) => {
    const timer = setTimeout(() => reject(new Error(`Test API failed to start. ${serverLog}`)), 20000);
    apiProcess.once('error', error => { clearTimeout(timer); reject(error); });
    apiProcess.once('exit', code => { clearTimeout(timer); reject(new Error(`Test API exited ${code}. ${serverLog}`)); });
    const read = chunk => {
      serverLog = (serverLog + chunk).slice(-12000);
      const match = serverLog.match(/Now listening on: (https:\/\/127\.0\.0\.1:\d+)/);
      if (match) { apiUrl = match[1]; clearTimeout(timer); resolveReady(); }
    };
    apiProcess.stdout.on('data', read);
    apiProcess.stderr.on('data', read);
  });
  };
  await startTestApi();
  assert.equal((await request('auth/session')).status, 200);
  if (process.env.CSM_TEST_BOOTSTRAP !== '1') {
  assert.equal((await request('auth/setup', { ...credentials, setupKey, displayName: 'Test employee', email: 'contract31@example.invalid', employeeCode: 'CONTRACT31' })).status, 200);
  assert.equal((await request('auth/login', credentials)).status, 200);
  }
  console.log(`Isolated database: ${database}; test API: ${apiUrl}`);
});

after(async () => {
  writeFileSync(join(webRoot, '.angular/cache/api-latest-diagnostics.log'), serverLog);
  if (apiProcess && apiProcess.exitCode === null) {
    const exited = once(apiProcess, 'exit');
    apiProcess.kill();
    await exited;
  }
  if (createdDatabase) {
    // Only remove the exact database created by this invocation; never use a configured name here.
    assert.match(database, /^csm_contract_test_\d+_\d+$/);
    assert.notEqual(database, connection.database);
    sql(`DROP DATABASE "${database}" WITH (FORCE);`, 'postgres');
    console.log(`Removed isolated database: ${database}`);
  }
});

for (const [name, changes, message] of [
  ['equal times', { endTime: '09:00:00' }, /later than start/],
  ['reversed times', { endTime: '08:00:00' }, /later than start/],
  ['invalid timezone', { timeZone: 'Invalid/Zone' }, /IANA time zone/],
  ['Windows timezone name', { timeZone: 'India Standard Time' }, /IANA time zone/],
  ['long timezone', { timeZone: 'x'.repeat(101) }, /100/],
  ['long location', { physicalLocation: 'x'.repeat(251) }, /250/],
  ['invalid flag', { onlineMeetingEnabled: 'X' }, /Y or N/],
  ['zero series', { meetingSeriesId: 0 }, /meeting series/],
  ['missing series', { meetingSeriesId: 99999 }, /active meeting series/],
  ['inactive series', { meetingSeriesId: 54 }, /active meeting series/],
  ['deleted mode', { meetingSeriesId: 55 }, /active meeting mode/],
  ['online flag disabled', { onlineMeetingEnabled: 'N' }, /Enable online/],
  ['physical flag enabled', { meetingSeriesId: 52, physicalLocation: 'Room A' }, /cannot enable online/],
  ['missing physical location', { meetingSeriesId: 52, onlineMeetingEnabled: 'N', physicalLocation: ' ' }, /physical location/],
  ['hybrid flag disabled', { meetingSeriesId: 53, onlineMeetingEnabled: 'N', physicalLocation: 'Room A' }, /Enable online/],
  ['missing hybrid location', { meetingSeriesId: 53 }, /physical location/],
  ['invalid calendar date', { startDate: '2026-02-30' }, undefined],
  ['invalid clock time', { startTime: '25:00:00' }, undefined]
]) {
  test(`schedule rejects ${name} with a validation envelope and no insert`, async () => {
    const count = sql('SELECT count(*) FROM "MeetingSchedule";');
    invalid(await request('MeetingSchedule', scheduleBody(changes)), message);
    assert.equal(sql('SELECT count(*) FROM "MeetingSchedule";'), count);
  });
}

for (const field of ['startDate', 'startTime', 'endTime']) {
  test(`schedule requires ${field}, including a midnight start`, async () => {
    const body = scheduleBody();
    delete body[field];
    invalid(await request('MeetingSchedule', body));
  });
}

test('empty and malformed JSON use the standard response envelope', async () => {
  invalid(await request('MeetingSchedule', null));
  const malformed = await isolatedFetch(`${apiUrl}/api/MeetingSchedule`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...client.headers() }, body: '{', signal: AbortSignal.timeout(10000)
  });
  invalid({ status: malformed.status, body: await malformed.json() });
});

test('valid schedules preserve local dates, fractional seconds and normalized/default zones', async () => {
  const online = await createSchedule({ startTime: '00:00:00', endTime: '00:00:00.125', timeZone: '  UTC  ' });
  assert.equal(online.startDate, '2026-11-02');
  assert.equal(online.startTime, '00:00:00');
  assert.equal(online.endTime, '00:00:00.1250000'); // .NET TimeOnly serializes seven fractional digits.
  assert.equal(online.timeZone, 'UTC');
  const physical = await createSchedule({ meetingSeriesId: 52, onlineMeetingEnabled: 'N', physicalLocation: '  Room A  ', timeZone: null });
  assert.equal(physical.physicalLocation, 'Room A');
  assert.equal(physical.timeZone, 'Asia/Kolkata');
  const hybrid = await createSchedule({ meetingSeriesId: 53, physicalLocation: 'Room B', timeZone: ' ' });
  assert.equal(hybrid.timeZone, 'Asia/Kolkata');
  assert.equal(hybrid.onlineMeetingEnabled, 'Y');
});

test('invalid schedule edits leave persisted values unchanged; valid edit/deactivate still work', async () => {
  const schedule = await createSchedule();
  const path = `MeetingSchedule/${schedule.meetingScheduleId}`;
  invalid(await request(path, scheduleBody({ endTime: '08:00:00', physicalLocation: 'Must not persist' }), 'PUT'));
  invalid(await request(path, scheduleBody({ meetingSeriesId: 54 }), 'PUT'));
  assert.deepEqual((await request(path)).body.data, schedule);
  assert.equal((await request(path, scheduleBody({ startTime: '09:30:00', timeZone: 'UTC' }), 'PUT')).status, 200);
  assert.equal((await request(path)).body.data.startTime, '09:30:00');
  assert.equal((await request(path, undefined, 'DELETE')).status, 200);
  assert.equal((await request(path)).status, 404);
  assert.equal(sql(`SELECT "IsActive" FROM "MeetingSchedule" WHERE "MeetingScheduleId" = ${schedule.meetingScheduleId};`), 'N');
  assert.equal((await request(path, scheduleBody(), 'PUT')).status, 404);
});

for (const [name, changes, message] of [
  ['blank title', { title: '   ' }, /Title/],
  ['long title', { title: 'x'.repeat(301) }, /300/],
  ['long prefix', { meetingCodePrefix: 'x'.repeat(21) }, /20/],
  ['long department', { department: 'x'.repeat(101) }, /100/],
  ['invalid active flag', { isActive: 'X' }, /Y or N/],
  ['invalid recurrence flag', { isRecurring: 'X' }, /Y or N/],
  ['non-recurring type', { meetingTypeId: 22, isRecurring: 'Y' }, /not allowed/],
  ['missing type', { meetingTypeId: 9999 }, /active meeting type/],
  ['deleted type', { meetingTypeId: 23 }, /active meeting type/],
  ['missing mode', { meetingModeId: 9999 }, /active meeting mode/],
  ['deleted mode', { meetingModeId: 14 }, /active meeting mode/],
  ['missing template', { meetingTemplateId: 9999 }, /valid template/],
  ['mismatched template', { meetingTemplateId: 42 }, /valid template/],
  ['inactive template', { meetingTemplateId: 43 }, /valid template/],
  ['deleted template', { meetingTemplateId: 44 }, /valid template/]
]) {
  test(`series rejects ${name} without inserting`, async () => {
    const count = sql('SELECT count(*) FROM "MeetingSeries";');
    invalid(await request('MeetingSeries', seriesBody(changes)), message);
    assert.equal(sql('SELECT count(*) FROM "MeetingSeries";'), count);
  });
}

test('series edit preserves omitted metadata and explicit null clears it', async () => {
  const series = await createSeries({ meetingTemplateId: 41, department: '  EHS  ', description: '  Keep this description  ' });
  assert.equal(series.department, 'EHS');
  assert.equal(series.description, 'Keep this description');
  assert.equal(series.meetingTemplateId, 41);
  const path = `MeetingSeries/${series.meetingSeriesId}`;
  // This is the existing Angular form's payload: no optional metadata fields.
  assert.equal((await request(path, seriesBody({ title: 'Edited in Angular' }), 'PUT')).status, 200);
  const preserved = (await request(path)).body.data;
  assert.equal(preserved.title, 'Edited in Angular');
  assert.equal(preserved.meetingTemplateId, 41);
  assert.equal(preserved.department, 'EHS');
  assert.equal(preserved.description, 'Keep this description');
  assert.equal((await request(path, seriesBody({ department: 'Safety' }), 'PUT')).status, 200);
  assert.equal((await request(path)).body.data.description, 'Keep this description');
  assert.equal((await request(path, seriesBody({ meetingTemplateId: null, department: null, description: null }), 'PUT')).status, 200);
  const cleared = (await request(path)).body.data;
  assert.equal(cleared.meetingTemplateId, null);
  assert.equal(cleared.department, null);
  assert.equal(cleared.description, null);
  assert.equal(sql(`SELECT "Department" IS NULL AND "Description" IS NULL AND "MeetingTemplateId" IS NULL FROM "MeetingSeries" WHERE "MeetingSeriesId" = ${series.meetingSeriesId};`), 't');
});

test('changing meeting type validates a retained template and rejected edits are atomic', async () => {
  const series = await createSeries({ meetingTemplateId: 41, department: 'EHS' });
  const path = `MeetingSeries/${series.meetingSeriesId}`;
  invalid(await request(path, seriesBody({ meetingTypeId: 22, department: 'Must not persist' }), 'PUT'), /valid template/);
  assert.deepEqual((await request(path)).body.data, series);
  assert.equal((await request(path, seriesBody({ meetingTypeId: 22, meetingTemplateId: null }), 'PUT')).status, 200);
  assert.equal((await request(path)).body.data.department, 'EHS');
});

test('inactive create, recurring eligibility and missing-record responses remain correct', async () => {
  const inactive = await createSeries({ isActive: 'N' });
  assert.equal(inactive.isActive, 'N');
  assert.equal((await request('MeetingSeries')).body.data.some(item => item.meetingSeriesId === inactive.meetingSeriesId), false);
  const recurring = await createSeries({ isRecurring: 'Y' });
  assert.equal(recurring.isRecurring, 'Y');
  assert.equal((await request('MeetingSeries/99999', seriesBody(), 'PUT')).status, 404);
  assert.equal((await request('MeetingSchedule/99999', scheduleBody(), 'PUT')).status, 404);
});

for (const field of ['isActive', 'isRecurring']) {
  test(`series requires an explicit ${field} instead of silently changing it`, async () => {
    const body = seriesBody();
    delete body[field];
    invalid(await request('MeetingSeries', body));
    invalid(await request('MeetingSeries/51', body, 'PUT'));
    assert.equal((await request('MeetingSeries/51')).body.data.isActive, 'Y');
  });
}

test('database constraint failures return a safe validation response', async () => {
  sql(`ALTER TABLE "MeetingSeries" ADD CONSTRAINT "contract_check" CHECK ("Title" <> 'Constraint test title');`);
  try {
    const result = await request('MeetingSeries', seriesBody({ title: 'Constraint test title' }));
    invalid(result, /data rules/);
    assert.doesNotMatch(JSON.stringify(result.body), /contract_check|Npgsql|INSERT|23514/);
  } finally {
    sql('ALTER TABLE "MeetingSeries" DROP CONSTRAINT "contract_check";');
  }
});

test('database uniqueness conflicts return HTTP 409 without leaking SQL', async () => {
  sql(`CREATE UNIQUE INDEX "contract_unique" ON "MeetingSeries" ("Title") WHERE "Title" = 'Unique contract fixture';`);
  try {
    await createSeries({ title: 'Unique contract fixture' });
    const result = await request('MeetingSeries', seriesBody({ title: 'Unique contract fixture' }));
    assert.equal(result.status, 409);
    assert.equal(result.body.success, false);
    assert.match(result.body.message, /already exists/);
    assert.doesNotMatch(JSON.stringify(result.body), /contract_unique|Npgsql|INSERT|23505/);
  } finally {
    sql('DROP INDEX "contract_unique";');
  }
});

test('recurrence lookup returns active supported frequencies with their real IDs', async () => {
  const result = await request('MeetingLookup/recurrence-frequencies');
  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.deepEqual(result.body.data, [
    { recurrenceFrequencyId: 71, frequencyName: 'Daily' },
    { recurrenceFrequencyId: 72, frequencyName: 'Weekly' },
    { recurrenceFrequencyId: 73, frequencyName: 'Monthly' },
    { recurrenceFrequencyId: 74, frequencyName: 'Quarterly' },
    { recurrenceFrequencyId: 75, frequencyName: 'Yearly' }
  ]);
});

test('employee lookup excludes deleted employees and returns selection fields only', async () => {
  const result = await request('MeetingLookup/employees');
  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.deepEqual(result.body.data, [
    { employeeId: 31, employeeName: 'Test employee', employeeCode: 'CONTRACT31', facilityIds: [] },
    { employeeId: 33, employeeName: 'Test organizer', employeeCode: 'CONTRACT33', facilityIds: [] }
  ]);
});

registerRecurrenceTests({ sql, request, invalid, createSeries, createSchedule, seriesBody });
registerParticipantTests({ sql, request, invalid, createSeries });
registerLifecycleTests({ request, sql, createSeries });

if (process.env.CSM_BROWSER_TEST === '1') {
  test('browser recurrence workflow', { timeout: 120000 }, async () => {
    const { verifyRecurrenceBrowser } = await import('./verify-recurrence.mjs');
    await verifyRecurrenceBrowser({ apiUrl, request, createSeries, createSchedule, credentials, setupKey, sql });
  });
}

registerAuthTests({ request, client, authClient: () => authClient(() => apiUrl), sql, credentials, setupKey });

registerSetupTests({ request, sql, setupKey, credentials });

registerAccountsTests({ request, sql, authClient: () => authClient(() => apiUrl) });

registerRoomTests({ request, sql, authClient: () => authClient(() => apiUrl), apiUrl: () => apiUrl, createSeries });
registerMediaTests({ request, sql, authClient: () => authClient(() => apiUrl), apiUrl: () => apiUrl, createSeries, testTurnSecret });
registerAttendanceReviewTests({ request, sql, authClient: () => authClient(() => apiUrl), apiUrl: () => apiUrl });
registerAttendanceCorrectionTests({ request, sql, authClient: () => authClient(() => apiUrl) });
registerAttendanceReportTests({ request, sql, authClient: () => authClient(() => apiUrl), apiUrl: () => apiUrl });
registerEmployeeTests({ request, sql, authClient: () => authClient(() => apiUrl), apiUrl: () => apiUrl, createSeries });
registerAgendaTests({ request, sql, authClient: () => authClient(() => apiUrl) });
registerAgendaProgressTests({ request, sql, authClient: () => authClient(() => apiUrl) });
registerMinutesTests({ request, sql, authClient: () => authClient(() => apiUrl) });
registerActionTests({ request, sql, authClient: () => authClient(() => apiUrl) });
registerInvitationTests({ request, sql, authClient: () => authClient(() => apiUrl) });
registerMeetingReportTests({request,sql,authClient:()=>authClient(()=>apiUrl),apiUrl:()=>apiUrl});
registerAutomaticReminderTests({request,sql,authClient:()=>authClient(()=>apiUrl),
  restart:async whileStopped=>{const exited=once(apiProcess,'exit');apiProcess.kill();await exited;await whileStopped();await startTestApi();},
  withSecondWorker:async work=>{
    const extra=spawn('dotnet',apiProcess.spawnargs.slice(1),{cwd:apiRoot,windowsHide:true,stdio:['ignore','pipe','pipe'],env:testApiEnv});
    let extraLog='';extra.stderr.on('data',c=>extraLog+=c);
    try{await new Promise((ready,reject)=>{const timer=setTimeout(()=>reject(new Error('Second worker failed to start.')),20000);extra.once('error',e=>{clearTimeout(timer);reject(e);});extra.stdout.on('data',c=>{extraLog+=c;if(extraLog.includes('Now listening on:')){clearTimeout(timer);ready();}});});await work();}
    finally{if(extra.exitCode===null){const exited=once(extra,'exit');extra.kill();await exited;}}
  }});

if (process.env.CSM_WEBRTC_TEST === '1') {
  test('browser WebRTC media exchange', { timeout: 180000 }, async () => {
    const { verifyWebRtc } = await import('./verify-webrtc.mjs');
    await verifyWebRtc({ apiUrl, request, createSeries, sql });
  });
}

if (process.env.CSM_ATTENDANCE_TEST === '1') {
  test('browser attendance review', { timeout: 120000 }, async () => {
    const { verifyAttendanceBrowser } = await import('./verify-attendance.mjs');
    await verifyAttendanceBrowser({ apiUrl, request, sql, credentials, authClient: () => authClient(() => apiUrl) });
  });
}

if (process.env.CSM_ATTENDANCE_CORRECTIONS_TEST === '1') {
  test('browser attendance correction workflow', { timeout: 180000 }, async () => {
    const { verifyAttendanceCorrections } = await import('./verify-attendance-corrections.mjs');
    await verifyAttendanceCorrections({ apiUrl, request, sql, authClient: () => authClient(() => apiUrl) });
  });
}

if (process.env.CSM_ATTENDANCE_REPORT_TEST === '1') {
  test('browser attendance report workflow', { timeout: 180000 }, async () => {
    const { verifyAttendanceReport } = await import('./verify-attendance-report.mjs');
    await verifyAttendanceReport({ apiUrl, request, sql, authClient: () => authClient(() => apiUrl) });
  });
}

if (process.env.CSM_EMPLOYEES_TEST === '1') {
  test('browser employee workflow', { timeout: 180000 }, async () => {
    const { verifyEmployeeBrowser } = await import('./verify-employees.mjs');
    await verifyEmployeeBrowser({ apiUrl, request, credentials, createSeries });
  });
}

if (process.env.CSM_AGENDA_TEST === '1') {
  test('browser agenda workflow', { timeout: 180000 }, async () => {
    const { verifyAgendaBrowser } = await import('./verify-agenda.mjs');
    await verifyAgendaBrowser({ apiUrl, request, sql, credentials, authClient: () => authClient(() => apiUrl) });
  });
}

if (process.env.CSM_MINUTES_TEST === '1') {
  test('browser minutes workflow', { timeout: 180000 }, async () => {
    const { verifyMinutesBrowser } = await import('./verify-minutes.mjs');
    await verifyMinutesBrowser({ apiUrl, request, sql, credentials, authClient: () => authClient(() => apiUrl) });
  });
}

if (process.env.CSM_PROXY_TEST === '1') {
  test('browser WebRTC through development proxy', { timeout: 240000 }, async () => {
    const { verifyWebRtcProxy } = await import('./verify-webrtc-proxy.mjs');
    await verifyWebRtcProxy({ apiUrl, request, createSeries, sql });
  });
}

if (process.env.CSM_MANUAL_SCREENSHOTS === '1') {
  test('manual screenshot walkthrough', { timeout: 240000 }, async () => {
    const { captureHelpManual } = await import('./capture-help-manual.mjs');
    await captureHelpManual({ apiUrl, request, setupKey, sql, authClient: () => authClient(() => apiUrl) });
  });
}

if (process.env.CSM_ACTIONS_TEST === '1') {
  test('browser action items workflow', { timeout: 180000 }, async () => {
    const { verifyActionsBrowser } = await import('./verify-actions.mjs');
    await verifyActionsBrowser({ apiUrl, request, sql, credentials, authClient: () => authClient(() => apiUrl) });
  });
}

if(process.env.CSM_INVITATIONS_TEST==='1'){test('browser invitation workflow',{timeout:180000},async()=>{const {verifyInvitationsBrowser}=await import('./verify-invitations.mjs');await verifyInvitationsBrowser({apiUrl,request,sql,credentials,authClient:()=>authClient(()=>apiUrl)});});}

if(process.env.CSM_AUTOMATIC_REMINDERS_TEST==='1'){test('browser automatic reminder workflow',{timeout:180000},async()=>{const {verifyAutomaticReminders}=await import('./verify-automatic-reminders.mjs');await verifyAutomaticReminders({apiUrl,request,sql,authClient:()=>authClient(()=>apiUrl)});});}

if(process.env.CSM_AGENDA_PROGRESS_TEST==='1'){test('browser agenda progress workflow',{timeout:180000},async()=>{const {verifyAgendaProgress}=await import('./verify-agenda-progress.mjs');await verifyAgendaProgress({apiUrl,request,sql,authClient:()=>authClient(()=>apiUrl)});});}

if(process.env.CSM_MEETING_REPORT_TEST==='1')test('browser meeting report workflow',{timeout:180000},async()=>{const{verifyMeetingReport}=await import('./verify-meeting-report.mjs');await verifyMeetingReport({apiUrl,request,sql,authClient:()=>authClient(()=>apiUrl)});});

registerInsightsTests({request,sql,authClient:()=>authClient(()=>apiUrl)});

if(process.env.CSM_INSIGHTS_TEST==='1')test('browser insights workflow',{timeout:180000},async()=>{const{verifyInsights}=await import('./verify-insights.mjs');await verifyInsights({apiUrl,request,sql,authClient:()=>authClient(()=>apiUrl)});});

if(process.env.CSM_EMAIL_TEST==='1')registerEmailTests({request,sql,authClient:()=>authClient(()=>apiUrl),emailDirectory,reconfigure:async settings=>{const exited=once(apiProcess,'exit');apiProcess.kill();await exited;Object.assign(process.env,settings);await startTestApi();}});

registerGuestTests({request,sql,authClient:()=>authClient(()=>apiUrl),apiUrl:()=>apiUrl});

if(process.env.CSM_GUEST_BROWSER==='1')test('browser guest workflow',{timeout:240000},async()=>{const{verifyGuests}=await import('./verify-guests.mjs');await verifyGuests({apiUrl,request,sql,authClient:()=>authClient(()=>apiUrl)});});

registerFacilityIntegrationTests({request,sql,createSeries,createSchedule,apiUrl:()=>apiUrl,authClient:()=>authClient(()=>apiUrl)});
registerFacilityTests({request,sql,authClient:()=>authClient(()=>apiUrl)});
registerFacilityChatTests({request,sql,authClient:()=>authClient(()=>apiUrl),getApiUrl:()=>apiUrl});
registerChatActivityTests({request,sql,authClient:()=>authClient(()=>apiUrl),getApiUrl:()=>apiUrl,adminHeaders:client.headers});

if(process.env.CSM_FACILITY_CHAT_BROWSER==='1')test('browser facility chat workflow',{timeout:240000},async()=>{const{verifyFacilityChat}=await import('./verify-facility-chat.mjs');await verifyFacilityChat({apiUrl,request,sql,credentials,authClient:()=>authClient(()=>apiUrl)});});

if(process.env.CSM_FACILITY_INTEGRATION_BROWSER==='1')test('browser facility integration workflow',{timeout:240000},async()=>{const{verifyFacilityIntegration}=await import('./verify-facility-integration.mjs');await verifyFacilityIntegration({apiUrl,request,sql,credentials,createSeries,authClient:()=>authClient(()=>apiUrl)});});

registerChatNotificationTests({request,sql,authClient:()=>authClient(()=>apiUrl),getApiUrl:()=>apiUrl});

if(process.env.CSM_CHAT_NOTIFICATIONS_BROWSER==='1')test('browser chat notifications workflow',{timeout:240000},async()=>{const{verifyChatNotifications}=await import('./verify-chat-notifications.mjs');await verifyChatNotifications({apiUrl,request,sql,credentials,authClient:()=>authClient(()=>apiUrl)});});

registerChatDocumentTests({request,sql,authClient:()=>authClient(()=>apiUrl),getApiUrl:()=>apiUrl});
registerChatGroupTests({request,sql,authClient:()=>authClient(()=>apiUrl),getApiUrl:()=>apiUrl});
registerChatRetentionTests({request,sql,authClient:()=>authClient(()=>apiUrl),getApiUrl:()=>apiUrl});
registerIncidentTests({request,sql,authClient:()=>authClient(()=>apiUrl)});
registerIncidentFollowUpTests({request,sql,authClient:()=>authClient(()=>apiUrl)});
registerPlannerTests({request,sql,authClient:()=>authClient(()=>apiUrl)});
registerRollCallTests({request,sql,authClient:()=>authClient(()=>apiUrl),apiUrl:()=>apiUrl,createSeries});
registerRestoreTests({request,sql,authClient:()=>authClient(()=>apiUrl),createSeries,createSchedule});
registerOverviewTests({request,sql,authClient:()=>authClient(()=>apiUrl)});
registerWriteLockTests({request,sql,sqlBackground,createSeries});
registerSchemaTests({request,sql,probeApiStart});
registerClockTests({request,sql,createSeries,createSchedule,restartApi});
test('sign-in sessions survive an API restart because data-protection keys are persisted', { timeout: 60000 }, async () => {
  const before = await request('auth/session');
  assert.ok(before.body.data.user, 'signed in before the restart');
  const exited = once(apiProcess, 'exit'); apiProcess.kill(); await exited;
  await startTestApi();
  const after = await request('auth/session');
  assert.equal(after.body.data.user?.username, before.body.data.user.username, 'the same cookie is still accepted');
  assert.equal((await request('MeetingSeries')).status, 200, 'authenticated API calls keep working');
});
if(process.env.CSM_ROLL_CALL_BROWSER==='1')test('roll call: browser roll call and review everyone',{timeout:180000},async()=>{const{verifyRollCallBrowser}=await import('./verify-roll-call.mjs');await verifyRollCallBrowser({apiUrl,request,sql,credentials,createSeries});});
if(process.env.CSM_MY_WORK_BROWSER==='1')test('my work: browser action list, start and complete',{timeout:180000},async()=>{const{verifyMyWorkBrowser}=await import('./verify-my-work.mjs');await verifyMyWorkBrowser({apiUrl,request,sql});});
if(process.env.CSM_OVERVIEW_BROWSER==='1')test('overview: browser paging, search and views',{timeout:180000},async()=>{const{verifyOverviewBrowser}=await import('./verify-overview.mjs');await verifyOverviewBrowser({apiUrl,request,credentials,createSeries});});
if(process.env.CSM_INCIDENTS_BROWSER==='1')test('incidents: browser report, correct, review and close',{timeout:180000},async()=>{const{verifyIncidentFollowUpBrowser}=await import('./verify-incident-follow-up.mjs');await verifyIncidentFollowUpBrowser({apiUrl,request,sql});});
if(process.env.CSM_PLANNER_BROWSER==='1')test('planner: browser one-page planning and adding people',{timeout:180000},async()=>{const{verifyPlannerBrowser}=await import('./verify-planner.mjs');await verifyPlannerBrowser({apiUrl,sql,credentials});});
if(process.env.CSM_INCIDENTS_BROWSER==='1')test('incidents: browser report-to-meeting workflow',{timeout:180000},async()=>{const{verifyIncidentBrowser}=await import('./verify-incidents.mjs');await verifyIncidentBrowser({apiUrl,request,sql,credentials});});

registerDocumentScannerTests({request,sql,authClient:()=>authClient(()=>apiUrl),getApiUrl:()=>apiUrl});

if(process.env.CSM_CHAT_DOCUMENTS_BROWSER==='1')test('browser chat documents workflow',{timeout:240000},async()=>{const{verifyChatDocuments}=await import('./verify-chat-documents.mjs');await verifyChatDocuments({apiUrl,request,sql,credentials,authClient:()=>authClient(()=>apiUrl)});});

if(process.env.CSM_CHAT_GROUPS_BROWSER==='1')test('browser chat groups workflow',{timeout:240000},async()=>{const{verifyChatGroups}=await import('./verify-chat-groups.mjs');await verifyChatGroups({apiUrl,request,sql,credentials,authClient:()=>authClient(()=>apiUrl)});});

if(process.env.CSM_CHAT_RETENTION_BROWSER==='1')test('browser chat retention workflow',{timeout:240000},async()=>{const{verifyChatRetention}=await import('./verify-chat-retention.mjs');await verifyChatRetention({apiUrl,request,sql,credentials,authClient:()=>authClient(()=>apiUrl)});});
