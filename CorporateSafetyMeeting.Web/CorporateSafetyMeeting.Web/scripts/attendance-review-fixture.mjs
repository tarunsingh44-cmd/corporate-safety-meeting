import assert from 'node:assert/strict';
export async function attendanceReviewFixture({ request, sql, authClient }) {
  const ok = response => { assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body.data; };
  const password = 'Attendance-review-synthetic-2026!';
  const users = new Map();
  const names = [[701,'Elena Shah'],[702,'Asha Rao'],[703,'Daniel Thomas'],[704,'Mira Patel'],[705,'Noah Singh'],[706,'Priya Das'],[707,'Other organizer'],[708,'Sam Wilson'],[709,'Former employee']];
  for (const [id,name] of names) sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (${id},'${name}','REVIEW${id}','review${id}@example.invalid','N')`);
  sql(`INSERT INTO "ParticipantRoleMaster" ("ParticipantRoleId","RoleName","IsDeleted") OVERRIDING SYSTEM VALUE SELECT 194,'Co Host','N' WHERE NOT EXISTS (SELECT 1 FROM "ParticipantRoleMaster" WHERE "RoleName"='Co Host');
    INSERT INTO "AttendanceStatusMaster" ("AttendanceStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (114,'Late','N'),(115,'Excused','N'),(117,'Remote attendance','N');`);
  const coHostId=Number(sql(`SELECT "ParticipantRoleId" FROM "ParticipantRoleMaster" WHERE "RoleName"='Co Host'`));
  for (const [employeeId,role] of [[701,'Organizer'],[702,'Employee'],[703,'Employee'],[707,'Organizer'],[708,'Employee']]) {
    ok(await request('accounts',{employeeId,username:'review-'+employeeId,role,temporaryPassword:password}));
    sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${employeeId}`);
    const client=authClient(); await client.request('auth/session'); ok(await client.request('auth/login',{username:'review-'+employeeId,password})); users.set(employeeId,client);
  }
  const series=ok(await users.get(701).request('MeetingSeries',{title:'Workshop attendance review',meetingCodePrefix:'REVIEW',meetingTypeId:21,meetingModeId:13,isRecurring:'N',isActive:'Y'}));
  const meeting=ok(await request('MeetingOccurrence',{meetingSeriesId:series.meetingSeriesId,meetingCode:'REVIEW-'+series.meetingSeriesId,occurrenceDate:'2027-11-05',scheduledStartDateTime:'2027-11-05T09:00:00',scheduledEndDateTime:'2027-11-05T10:00:00',meetingStatusId:82}));
  const id=meeting.meetingOccurrenceId;
  const assignments=new Map();
  for (const employeeId of [702,703,704,705,706,708,709]) assignments.set(employeeId,ok(await request('MeetingParticipant',{meetingOccurrenceId:id,employeeId,participantRoleId:employeeId===702?91:employeeId===708?coHostId:92,invitationStatusId:101,isRequired:employeeId===704?'N':'Y'})));
  ok(await request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:id}));
  ok(await request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:id}));
  // Historical fixtures, including records that predate the current room write protections.
  const add=(employee,status,join,leave,minutes)=>Number(sql(`INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId","EmployeeId","AttendanceStatusId","JoinTime","LeaveTime","DurationMinutes","Remarks","CreatedOn") VALUES (${id},${employee},${status},${join?"'"+join+"'":'NULL'},${leave?"'"+leave+"'":'NULL'},${minutes??'NULL'},'Private administrator note',NULL) RETURNING "MeetingAttendanceId"`));
  const room=add(703,111,'2026-11-01T09:00:00','2026-11-01T09:10:00',999);
  const fractional=add(709,111,'2026-11-01T09:00:00.2','2026-11-01T09:08:30.9',0);
  add(705,114,'2026-11-01T09:01:00','2026-11-01T09:09:00',8); add(705,112,null,null,null);
  add(706,115,null,null,null); add(31,117,'2026-11-01T09:02:00','2026-11-01T09:04:00',2);
  sql(`INSERT INTO "MeetingAttendanceInterval" ("MeetingAttendanceId","JoinedOn","LeftOn","LastSeenOn","CloseReason") VALUES
    (${room},'2026-11-01T09:00:00','2026-11-01T09:02:00','2026-11-01T09:01:50','Left'),
    (${room},'2026-11-01T09:08:00','2026-11-01T09:10:00','2026-11-01T09:09:50','MeetingEnded'),
    (${fractional},'2026-11-01T09:00:00.2','2026-11-01T09:00:30','2026-11-01T09:00:20','Left'),
    (${fractional},'2026-11-01T09:08:00.1','2026-11-01T09:08:30.9','2026-11-01T09:08:20','MeetingEnded');
    UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingParticipantId"=${assignments.get(706).meetingParticipantId};
    UPDATE "Employees" SET "IsDeleted"='Y' WHERE "EmployeeId"=709;`);
  return {id,series,users,assignments,password,room,ok};
}
