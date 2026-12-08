import assert from 'node:assert/strict';
import { test } from 'node:test';

// Incident reports and incident review meetings. Runs inside the disposable contract-test database.
export function registerIncidentTests({ request, sql, authClient }) {
  const base = 7300;
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-incident-password-2026!';
  const users = {};
  let incident, behalf;
  const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const report = overrides => ({
    title: '  Forklift reversed into racking  ', incidentType: 'Property damage', severity: 'High',
    occurredOn: '2026-11-30T14:15:00', location: 'Warehouse bay 3', description: 'Racking upright bent after a reversing forklift contacted it.',
    immediateAction: 'Bay isolated and racking unloaded.', witnessIds: [base + 3], involvedIds: [base + 4], ...overrides
  });
  const meeting = overrides => ({
    title: 'Incident review: forklift contact', meetingModeId: 11, date: tomorrow(), startTime: '10:00:00', endTime: '11:00:00',
    timeZone: 'Asia/Kolkata', physicalLocation: null, hostEmployeeId: 31, participantIds: [base + 2, base + 3, base + 5], ...overrides
  });
  const count = table => sql(`SELECT count(*) FROM "${table}";`);

  test('incidents: fixture accounts and review meeting type', async () => {
    sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
      (${base + 1},'Incident organizer','INC${base + 1}','inc1@example.invalid','N'),(${base + 2},'Incident reporter','INC${base + 2}','inc2@example.invalid','N'),
      (${base + 3},'Incident witness','INC${base + 3}','inc3@example.invalid','N'),(${base + 4},'Involved operator','INC${base + 4}','inc4@example.invalid','N'),
      (${base + 5},'Unrelated employee','INC${base + 5}','inc5@example.invalid','N');
      INSERT INTO "MeetingType" ("MeetingTypeId","MeetingTypeName","IsRecurringAllowed","IsDeleted") OVERRIDING SYSTEM VALUE
      VALUES (24,'Incident Review Meeting','N','N') ON CONFLICT DO NOTHING;
      -- Organizers manage reports of their own facilities: the organizer, reporter and operator work at one plant.
      INSERT INTO "FacilityType" ("Code","Name") VALUES ('INCPLANT','Plant') ON CONFLICT DO NOTHING;
      INSERT INTO "Facility" ("TypeId","Code","Name") SELECT "Id",'INC-PLANT','Incident plant' FROM "FacilityType" WHERE "Code"='INCPLANT' ON CONFLICT DO NOTHING;
      INSERT INTO "EmployeeFacilityAssignment" ("EmployeeId","FacilityId","IsPrimary","Active","StartedOn")
        SELECT e, f."Id", true, true, now() FROM "Facility" f, unnest(ARRAY[${base + 1},${base + 2},${base + 4}]) e WHERE f."Code"='INC-PLANT';`);
    for (const [id, role, name] of [[base + 1, 'Organizer', 'organizer'], [base + 2, 'Employee', 'reporter'], [base + 3, 'Employee', 'witness'], [base + 5, 'Employee', 'outsider']]) {
      ok(await request('accounts', { employeeId: id, username: 'incident-' + id, role, temporaryPassword: password }));
      sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
      const client = authClient(); ok(await client.request('auth/session')); ok(await client.request('auth/login', { username: 'incident-' + id, password }));
      users[name] = client;
    }
    const employee = ok(await users.reporter.request('incidents/options'));
    assert.equal(employee.canCreateMeeting, false); assert.equal(employee.canChooseReporter, false); assert.deepEqual(employee.meetingModes, []);
    assert.equal(ok(await users.organizer.request('incidents/options')).canCreateMeeting, true);
    assert.ok(employee.incidentTypes.includes('Near miss')); assert.deepEqual(employee.severities, ['Low', 'Medium', 'High', 'Critical']);
    assert.ok(employee.people.some(p => p.employeeId === base + 3)); assert.ok(!employee.people.some(p => p.employeeId === 32));
    assert.ok(!JSON.stringify(employee.people).includes('@')); assert.ok(employee.people.every(p => p.department === null), 'departments are for planners');
    const admin = ok(await request('incidents/options'));
    assert.equal(admin.canCreateMeeting, true); assert.equal(admin.reviewMeetingTypeAvailable, true); assert.ok(admin.meetingModes.some(m => m.name === 'Online'));
  });

  test('incidents: an employee reports as themselves with named witnesses and involved people', async () => {
    incident = ok(await users.reporter.request('incidents', report({ reportedBy: base + 5, witnessIds: [base + 3, base + 2, base + 3] })));
    assert.equal(incident.title, 'Forklift reversed into racking');
    assert.equal(incident.reportedBy, base + 2, 'employees cannot report on behalf of others');
    assert.equal(incident.occurredOn, '2026-11-30T14:15:00');
    assert.match(incident.incidentNumber, /^INC-\d{6}$/);
    assert.equal(incident.meetingOccurrenceId, null);
    assert.deepEqual(incident.people.map(p => [p.employeeId, p.involvement]).sort(), [[base + 3, 'Witness'], [base + 4, 'Involved']]);
    assert.equal(sql(`SELECT "CreatedBy" FROM "Incident" WHERE "IncidentId"=${incident.incidentId}`), String(base + 2));
    behalf = ok(await users.organizer.request('incidents', report({ reportedBy: base + 4, witnessIds: [], involvedIds: [] })));
    assert.equal(behalf.reportedBy, base + 4, 'planners may record a report for someone else');
  });

  test('incidents: invalid reports are rejected without inserting anything', async () => {
    const before = [count('Incident'), count('IncidentPerson')];
    for (const changes of [{ title: '  ' }, { title: 'x'.repeat(201) }, { incidentType: 'Explosion' }, { severity: 'Extreme' }, { description: ' ' },
      { occurredOn: '2026-11-30T14:15:00Z' }, { occurredOn: '2099-01-01T09:00:00' }, { witnessIds: [base + 3], involvedIds: [base + 3] },
      { witnessIds: [32] }, { involvedIds: [999999] }, { location: 'x'.repeat(251) }])
      assert.equal((await users.reporter.request('incidents', report(changes))).status, 400, JSON.stringify(changes));
    assert.equal((await users.reporter.request('incidents', report(), 'POST', { csrf: false })).status, 403);
    assert.equal((await authClient().request('incidents', report())).status, 401);
    assert.deepEqual([count('Incident'), count('IncidentPerson')], before);
  });

  test('incidents: employees see only reports they filed or are named in; planners see reports of their facilities', async () => {
    const path = 'incidents/' + incident.incidentId;
    assert.ok(ok(await users.witness.request('incidents')).some(x => x.incidentId === incident.incidentId));
    ok(await users.witness.request(path));
    assert.deepEqual(ok(await users.outsider.request('incidents')), []);
    assert.equal((await users.outsider.request(path)).status, 404);
    assert.ok(ok(await users.organizer.request('incidents')).length >= 2);
    assert.ok(ok(await request('incidents')).some(x => x.incidentId === incident.incidentId));
  });

  test('incidents: employees cannot create review meetings, and invalid plans persist nothing', async () => {
    const path = `incidents/${incident.incidentId}/meeting`;
    assert.equal((await users.reporter.request(path, meeting())).status, 403);
    assert.equal((await users.witness.request(path, meeting())).status, 403);
    assert.equal((await request('incidents/999999/meeting', meeting())).status, 404);
    const before = [count('MeetingSeries'), count('MeetingSchedule'), count('MeetingOccurrence'), count('MeetingParticipant')];
    for (const changes of [{ title: ' ' }, { meetingModeId: 14 }, { meetingModeId: 12 }, { meetingModeId: 13, physicalLocation: ' ' }, { endTime: '09:00:00' },
      { timeZone: 'Not/AZone' }, { date: '2020-01-01' }, { hostEmployeeId: 32 }, { participantIds: [999999] }])
      assert.equal((await request(path, meeting(changes))).status, 400, JSON.stringify(changes));
    assert.deepEqual([count('MeetingSeries'), count('MeetingSchedule'), count('MeetingOccurrence'), count('MeetingParticipant')], before);
    assert.equal(sql(`SELECT count(*) FROM "Incident" WHERE "IncidentId"=${incident.incidentId} AND "MeetingOccurrenceId" IS NOT NULL`), '0');
  });

  test('incidents: creating the meeting schedules one occurrence with the selected people, host and incident remarks', async () => {
    // The involved operator (base+4) was unselected; an unrelated employee (base+5) was added.
    const created = ok(await request(`incidents/${incident.incidentId}/meeting`, meeting()));
    assert.match(created.meetingCode, /^INC-\d{6,}$/); // Six digits minimum; longer once IDs pass 999999. assert.equal(created.participantCount, 4);
    const id = created.meetingOccurrenceId;
    assert.equal(sql(`SELECT s."MeetingTypeId"||'|'||s."IsRecurring"||'|'||s."MeetingCodePrefix"||'|'||st."StatusName"||'|'||o."ScheduledStartDateTime"
      FROM "MeetingOccurrence" o JOIN "MeetingSeries" s USING ("MeetingSeriesId") JOIN "MeetingStatusMaster" st USING ("MeetingStatusId") WHERE o."MeetingOccurrenceId"=${id}`),
      `24|N|INC|Scheduled|${tomorrow()} 10:00:00`);
    assert.equal(sql(`SELECT s."OnlineMeetingEnabled"||'|'||s."TimeZone"||'|'||o."TimeZone" FROM "MeetingSchedule" s JOIN "MeetingOccurrence" o USING ("MeetingSeriesId") WHERE o."MeetingOccurrenceId"=${id}`), 'Y|Asia/Kolkata|Asia/Kolkata');
    const rows = sql(`SELECT "EmployeeId"||':'||"ParticipantRoleId"||':'||"InvitationStatusId"||':'||COALESCE("Remarks",'-') FROM "MeetingParticipant" WHERE "MeetingOccurrenceId"=${id} ORDER BY "EmployeeId"`).split(/\r?\n/);
    assert.deepEqual(rows, ['31:91:101:-', `${base + 2}:92:101:Incident reporter`, `${base + 3}:92:101:Incident witness`, `${base + 5}:92:101:-`]);
    const linked = ok(await request('incidents/' + incident.incidentId));
    assert.equal(linked.meetingOccurrenceId, id); assert.equal(linked.meetingCode, created.meetingCode); assert.equal(linked.meetingStatus, 'Scheduled');
    // Participants can open the normal meeting pages; the organizer and host manage it through existing screens.
    ok(await users.witness.request('MeetingOccurrence/' + id));
    assert.equal(ok(await request('MeetingParticipant/occurrence/' + id)).length, 4);
    assert.equal((await request(`incidents/${incident.incidentId}/meeting`, meeting())).status, 409);
    sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=85 WHERE "MeetingOccurrenceId"=${id}`);
    const replacement = ok(await request(`incidents/${incident.incidentId}/meeting`, meeting({ meetingModeId: 12, physicalLocation: 'Training room 2', hostEmployeeId: base + 1, participantIds: [] })));
    assert.equal(replacement.participantCount, 1);
    assert.equal(sql(`SELECT s."OnlineMeetingEnabled"||'|'||s."PhysicalLocation"||'|'||o."PhysicalLocation" FROM "MeetingSchedule" s JOIN "MeetingOccurrence" o USING ("MeetingSeriesId") WHERE o."MeetingOccurrenceId"=${replacement.meetingOccurrenceId}`), 'N|Training room 2|Training room 2');
    assert.equal(ok(await request('incidents/' + incident.incidentId)).meetingOccurrenceId, replacement.meetingOccurrenceId);
  });

  test('incidents: organizers create review meetings they can then manage', async () => {
    const options = ok(await users.organizer.request('incidents/options'));
    assert.equal(options.canCreateMeeting, true); assert.ok(options.meetingModes.length > 0);
    const made = ok(await users.organizer.request(`incidents/${behalf.incidentId}/meeting`, meeting({ hostEmployeeId: base + 1, participantIds: [base + 4] })));
    assert.equal(made.participantCount, 2);
    assert.equal(sql(`SELECT s."CreatedBy" FROM "MeetingSeries" s JOIN "MeetingOccurrence" o USING ("MeetingSeriesId") WHERE o."MeetingOccurrenceId"=${made.meetingOccurrenceId}`), String(base + 1));
    // The organizer owns the new series, so the normal participant and agenda pages accept their edits.
    const roster = ok(await users.organizer.request('MeetingParticipant/occurrence/' + made.meetingOccurrenceId));
    assert.deepEqual(roster.map(p => p.employeeId).sort(), [base + 1, base + 4]);
    ok(await users.organizer.request('MeetingParticipant', { meetingOccurrenceId: made.meetingOccurrenceId, employeeId: base + 5, participantRoleId: 92, invitationStatusId: 101, isRequired: 'Y' }));
  });
}
