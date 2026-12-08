import assert from 'node:assert/strict';
export async function agendaFixture({ request, sql, authClient }, base=2000) {
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
  const password = 'Synthetic-agenda-password-2026!';
  sql(`INSERT INTO "AgendaStatusMaster" ("AgendaStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (151,'Pending','N'),(152,'Completed','N'),(153,'Retired','Y') ON CONFLICT DO NOTHING;
    INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (${base+1},'Asha Rao','AGENDA${base+1}','asha@example.invalid','N'),(${base+2},'Mira Patel','AGENDA${base+2}','mira@example.invalid','N'),(${base+3},'Other organizer','AGENDA${base+3}','other@example.invalid','N');`);
  const users = [];
  for (const [id, role] of [[base+1,'Organizer'],[base+2,'Employee'],[base+3,'Organizer']]) {
    ok(await request('accounts', { employeeId: id, username: 'agenda-' + id, role, temporaryPassword: password }));
    sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
    const client = authClient(); ok(await client.request('auth/session')); ok(await client.request('auth/login', { username: 'agenda-' + id, password })); users.push(client);
  }
  const [owner, member, outsider] = users;
  const series = ok(await owner.request('MeetingSeries', { meetingCodePrefix: 'AGENDA'+base, title: 'Safety briefing agenda', meetingTypeId: 21, meetingModeId: 11, isRecurring: 'N', isActive: 'Y' }));
  let count = 0;
  async function meeting() {
    const date = '2027-11-' + String(++count + 1).padStart(2, '0');
    const m = ok(await owner.request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'AGENDA-' + base + '-' + count, occurrenceDate: date, scheduledStartDateTime: date + 'T09:00:00', scheduledEndDateTime: date + 'T10:00:00', meetingStatusId: 82 }));
    const assignment = ok(await owner.request('MeetingParticipant', { meetingOccurrenceId: m.meetingOccurrenceId, employeeId: base+2, participantRoleId: 91, invitationStatusId: 101, isRequired: 'Y' }));
    return { ...m, assignment };
  }
  const initial = await meeting();
  const body = (overrides = {}) => ({ meetingOccurrenceId: initial.meetingOccurrenceId, sequenceNo: 1, agendaTitle: 'Review safety observations', agendaDescription: 'Discuss findings and agree priorities.', presenterEmployeeId: base+2, estimatedMinutes: 15, remarks: 'Bring the inspection notes.', ...overrides });
  return { ok, password, owner, member, outsider, series, meeting, initial, body };
}
