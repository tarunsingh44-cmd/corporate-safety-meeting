import assert from 'node:assert/strict';
import { test } from 'node:test';

// Incident follow-up: facility-scoped visibility for organizers, corrections with history and version checks,
// Open → Under review → Closed with a recorded outcome, and review meetings created at the incident's facility.
export function registerIncidentFollowUpTests({ request, sql, authClient }) {
  const base = 7400;
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-incident-follow-up-2026!';
  const users = {}, facility = {};
  let incident;
  const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const details = (i, overrides = {}) => ({
    title: i.title, incidentType: i.incidentType, severity: i.severity, occurredOn: i.occurredOn, location: i.location, description: i.description,
    immediateAction: i.immediateAction, witnessIds: i.people.filter(p => p.involvement === 'Witness').map(p => p.employeeId),
    involvedIds: i.people.filter(p => p.involvement === 'Involved').map(p => p.employeeId), facilityId: i.facilityId, version: i.version, ...overrides
  });
  const status = (client, i, next, note) => client.request(`incidents/${i.incidentId}/status`, { status: next, note, version: i.version });

  test('incident follow-up: fixture with two sites, their organizers and a reporter at a team below site A', async () => {
    sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","Department","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
      (${base + 1},'Site A organizer','IFU${base + 1}','ifu1@example.invalid','Safety','N'),(${base + 2},'Site B organizer','IFU${base + 2}','ifu2@example.invalid','Safety','N'),
      (${base + 3},'Team A1 reporter','IFU${base + 3}','ifu3@example.invalid','Packing','N'),(${base + 4},'Team A1 witness','IFU${base + 4}','ifu4@example.invalid','Packing','N');
      INSERT INTO "MeetingType" ("MeetingTypeId","MeetingTypeName","IsRecurringAllowed","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (24,'Incident Review Meeting','N','N') ON CONFLICT DO NOTHING;
      INSERT INTO "FacilityType" ("Code","Name") VALUES ('IFUSITE','Site') ON CONFLICT DO NOTHING;`);
    const type = sql(`SELECT "Id" FROM "FacilityType" WHERE "Code"='IFUSITE'`);
    const node = (code, name, parent) => sql(`INSERT INTO "Facility" ("TypeId","ParentId","Code","Name") VALUES (${type},${parent ?? 'NULL'},'${code}','${name}') RETURNING "Id"`);
    facility.root = node('IFU-ORG', 'Follow-up company'); facility.a = node('IFU-A', 'Site A', facility.root);
    facility.a1 = node('IFU-A1', 'Team A1', facility.a); facility.b = node('IFU-B', 'Site B', facility.root);
    for (const [employee, at] of [[base + 1, facility.a], [base + 2, facility.b], [base + 3, facility.a1], [base + 4, facility.a1]])
      sql(`INSERT INTO "EmployeeFacilityAssignment" ("EmployeeId","FacilityId","IsPrimary","Active","StartedOn") VALUES (${employee},${at},true,true,now())`);
    for (const [id, role, name] of [[base + 1, 'Organizer', 'orgA'], [base + 2, 'Organizer', 'orgB'], [base + 3, 'Employee', 'reporter'], [base + 4, 'Employee', 'witness']]) {
      ok(await request('accounts', { employeeId: id, username: 'ifu-' + id, role, temporaryPassword: password }));
      sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
      const client = authClient(); ok(await client.request('auth/session')); ok(await client.request('auth/login', { username: 'ifu-' + id, password }));
      users[name] = client;
    }
    const employee = ok(await users.reporter.request('incidents/options'));
    assert.equal(employee.defaultFacilityId, Number(facility.a1)); assert.deepEqual(employee.managedFacilityIds, []);
    assert.deepEqual(employee.statuses, ['Open', 'Under review', 'Closed']);
    assert.equal(employee.facilities.find(f => f.id === Number(facility.a1)).path, 'Follow-up company / Site A / Team A1');
    assert.ok(employee.people.some(p => p.employeeId === base + 4)); assert.ok(employee.people.every(p => p.department === null));
    const organizer = ok(await users.orgA.request('incidents/options'));
    assert.deepEqual(organizer.managedFacilityIds, [facility.a, facility.a1].map(Number).sort((x, y) => x - y));
    assert.equal(organizer.people.find(p => p.employeeId === base + 3).department, 'Packing');
    assert.equal(ok(await request('incidents/options')).managedFacilityIds, null);
  });

  test('incident follow-up: a new report is Open at the reporter\'s facility and recorded in its history', async () => {
    incident = ok(await users.reporter.request('incidents', { title: 'Cut on packing blade', incidentType: 'Injury', severity: 'Medium',
      occurredOn: '2026-11-28T09:30:00', location: 'Line 4', description: 'Operator cut a finger while changing the blade.', immediateAction: 'First aid given.',
      witnessIds: [], involvedIds: [] }));
    assert.equal(incident.status, 'Open'); assert.equal(incident.facilityId, Number(facility.a1)); assert.equal(incident.facilityPath, 'Follow-up company / Site A / Team A1');
    assert.equal(incident.version, 1); assert.equal(incident.canEdit, true); assert.equal(incident.canManage, false);
    assert.deepEqual(incident.history.map(h => h.action), ['Reported']); assert.equal(incident.history[0].changedByName, 'Team A1 reporter');
  });

  test('incident follow-up: organizers see their own facilities\' reports only; administrators see all', async () => {
    const path = 'incidents/' + incident.incidentId;
    const seen = ok(await users.orgA.request(path)); assert.equal(seen.canManage, true); assert.equal(seen.canEdit, true);
    assert.ok(ok(await users.orgA.request('incidents')).some(x => x.incidentId === incident.incidentId));
    assert.ok(!ok(await users.orgB.request('incidents')).some(x => x.incidentId === incident.incidentId), 'another site\'s injury report stays private');
    assert.equal((await users.orgB.request(path)).status, 404);
    assert.equal((await status(users.orgB, incident, 'Under review')).status, 404);
    assert.equal((await users.orgB.request(path + '/meeting', { title: 'x', meetingModeId: 11, date: tomorrow(), startTime: '10:00:00', endTime: '11:00:00', hostEmployeeId: base + 2 })).status, 404);
    assert.equal((await users.orgB.request(path, details(incident), 'PUT')).status, 404);
    assert.equal(ok(await request(path)).canManage, true);
  });

  test('incident follow-up: the reporter corrects an Open report; stale and unauthorized edits are refused', async () => {
    const path = 'incidents/' + incident.incidentId;
    const same = ok(await users.reporter.request(path, details(incident), 'PUT'));
    assert.equal(same.version, 1, 'saving without changes keeps the version'); assert.equal(same.history.length, 1);
    const edited = ok(await users.reporter.request(path, details(incident, { title: 'Deep cut on packing blade', severity: 'High', witnessIds: [base + 4] }), 'PUT'));
    assert.equal(edited.title, 'Deep cut on packing blade'); assert.equal(edited.severity, 'High'); assert.equal(edited.version, 2);
    assert.deepEqual(edited.people.map(p => [p.employeeId, p.involvement]), [[base + 4, 'Witness']]);
    assert.equal(edited.history[0].action, 'Edited'); assert.deepEqual(edited.history[0].changes, ['Title', 'Severity', 'Witnesses']);
    assert.equal((await users.reporter.request(path, details(incident, { title: 'Stale' }), 'PUT')).status, 409);
    const witness = await users.witness.request(path, details(edited, { title: 'Witness edit' }), 'PUT');
    assert.equal(witness.status, 403); assert.match(witness.body.message, /reporter can correct/);
    assert.equal((await users.reporter.request(path, details(edited, { facilityId: 999999 }), 'PUT')).status, 400);
    assert.equal((await users.reporter.request(path, details(edited, { version: 0 }), 'PUT')).status, 400);
    incident = edited;
  });

  test('incident follow-up: organizers move reports only between their own facilities', async () => {
    const path = 'incidents/' + incident.incidentId;
    const refused = await users.orgA.request(path, details(incident, { facilityId: Number(facility.b) }), 'PUT');
    assert.equal(refused.status, 400); assert.match(refused.body.message, /facilities you look after/);
    incident = ok(await users.orgA.request(path, details(incident, { facilityId: Number(facility.a) }), 'PUT'));
    assert.equal(incident.facilityPath, 'Follow-up company / Site A'); assert.deepEqual(incident.history[0].changes, ['Facility']);
  });

  test('incident follow-up: Open → Under review → Closed with an outcome, then reopened with a reason', async () => {
    const path = 'incidents/' + incident.incidentId;
    assert.equal((await status(users.reporter, incident, 'Under review')).status, 403, 'employees cannot change status');
    assert.equal((await status(users.orgA, incident, 'Open')).status, 409);
    assert.equal((await status(users.orgA, incident, 'Pending')).status, 400);
    incident = ok(await status(users.orgA, incident, 'Under review', ' Investigating the blade guard. '));
    assert.equal(incident.status, 'Under review'); assert.equal(incident.history[0].action, 'Under review'); assert.equal(incident.history[0].note, 'Investigating the blade guard.');
    const late = await users.reporter.request(path, details(incident, { title: 'Late correction' }), 'PUT');
    assert.equal(late.status, 403, 'the reporter can only correct an Open report');
    assert.equal((await status(users.orgA, incident, 'Closed', '  ')).status, 400);
    assert.equal((await status(users.orgA, { ...incident, version: 1 }, 'Closed', 'Outcome')).status, 409);
    incident = ok(await status(users.orgA, incident, 'Closed', 'Blade guard replaced; operators retrained on blade changes.'));
    assert.equal(incident.status, 'Closed'); assert.equal(incident.outcome, 'Blade guard replaced; operators retrained on blade changes.');
    assert.equal(incident.closedByName, 'Site A organizer'); assert.ok(incident.closedOn); assert.equal(incident.canEdit, false);
    const closedEdit = await users.orgA.request(path, details(incident, { title: 'After closing' }), 'PUT');
    assert.equal(closedEdit.status, 409); assert.match(closedEdit.body.message, /Reopen it/);
    assert.equal((await users.orgA.request(path + '/meeting', { title: 'Review', meetingModeId: 11, date: tomorrow(), startTime: '10:00:00', endTime: '11:00:00', hostEmployeeId: base + 1 })).status, 409);
    assert.equal((await status(users.orgA, incident, 'Under review')).status, 400, 'reopening needs a reason');
    incident = ok(await status(users.orgA, incident, 'Under review', 'New information from the witness.'));
    assert.equal(incident.status, 'Under review'); assert.equal(incident.outcome, null); assert.equal(incident.closedOn, null);
    assert.deepEqual(incident.history.map(h => h.action), ['Reopened', 'Closed', 'Under review', 'Edited', 'Edited', 'Reported']);
    assert.equal(sql(`SELECT count(*) FROM "Incident" WHERE "IncidentId"=${incident.incidentId} AND "ClosedBy" IS NULL AND "Outcome" IS NULL`), '1');
  });

  test('incident follow-up: the review meeting is created at the incident\'s facility and an Open report moves to Under review', async () => {
    const fresh = ok(await users.reporter.request('incidents', { title: 'Spill near dock', incidentType: 'Environmental', severity: 'Low',
      occurredOn: '2026-11-29T16:00:00', description: 'Oil leak from a pallet jack.', witnessIds: [base + 4], involvedIds: [], facilityId: Number(facility.a1) }));
    const made = ok(await users.orgA.request(`incidents/${fresh.incidentId}/meeting`, { title: 'Review: spill near dock', meetingModeId: 12, date: tomorrow(),
      startTime: '10:00:00', endTime: '11:00:00', timeZone: 'Asia/Kolkata', physicalLocation: 'Dock office', hostEmployeeId: base + 1, participantIds: [base + 3, base + 4] }));
    assert.equal(sql(`SELECT s."FacilityId"||'|'||o."FacilityId"||'|'||o."FacilityPath" FROM "MeetingOccurrence" o JOIN "MeetingSeries" s USING ("MeetingSeriesId") WHERE o."MeetingOccurrenceId"=${made.meetingOccurrenceId}`),
      `${facility.a1}|${facility.a1}|Follow-up company / Site A / Team A1`);
    const after = ok(await users.orgA.request('incidents/' + fresh.incidentId));
    assert.equal(after.status, 'Under review'); assert.equal(after.history[0].action, 'Review meeting'); assert.equal(after.meetingCode, made.meetingCode);
  });

  test('incident follow-up: administrators can move a report to any facility, which hands it to that site\'s organizers', async () => {
    const moved = ok(await request('incidents/' + incident.incidentId, details(incident, { facilityId: Number(facility.b) }), 'PUT'));
    assert.equal(moved.facilityPath, 'Follow-up company / Site B');
    assert.equal((await users.orgA.request('incidents/' + incident.incidentId)).status, 404);
    assert.equal(ok(await users.orgB.request('incidents/' + incident.incidentId)).canManage, true);
    assert.equal(ok(await users.reporter.request('incidents/' + incident.incidentId)).canEdit, false, 'the reporter still sees their report');
  });
}
