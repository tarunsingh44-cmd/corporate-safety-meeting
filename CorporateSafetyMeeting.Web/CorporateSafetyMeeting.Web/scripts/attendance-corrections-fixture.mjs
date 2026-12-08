import {agendaFixture} from './agenda-fixture.mjs';
export async function attendanceCorrectionsFixture(context, base=8100) {
  const {sql,request}=context, f=await agendaFixture(context,base),id=f.initial.meetingOccurrenceId;
  sql(`INSERT INTO "AttendanceStatusMaster" ("AttendanceStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (114,'Late','N'),(115,'Excused','N') ON CONFLICT DO NOTHING;`);
  f.ok(await f.owner.request('MeetingParticipant',{meetingOccurrenceId:id,employeeId:base+3,participantRoleId:92,invitationStatusId:101,isRequired:'Y'}));
  f.ok(await request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:id}));
  f.ok(await request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:id}));
  sql(`UPDATE "MeetingOccurrence" SET "ActualStartDateTime"='2026-11-01T09:00:00',"ActualEndDateTime"='2026-11-01T10:00:00' WHERE "MeetingOccurrenceId"=${id};`);
  const room=Number(sql(`INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId","EmployeeId","AttendanceStatusId","JoinTime","LeaveTime","DurationMinutes","Remarks") VALUES (${id},${base+2},111,'2026-11-01T09:00:00','2026-11-01T09:10:00',4,'Private source note') RETURNING "MeetingAttendanceId"`));
  sql(`INSERT INTO "MeetingAttendanceInterval" ("MeetingAttendanceId","JoinedOn","LeftOn","LastSeenOn","CloseReason") VALUES
    (${room},'2026-11-01T09:00:00','2026-11-01T09:02:00','2026-11-01T09:01:50','Left'),
    (${room},'2026-11-01T09:08:00','2026-11-01T09:10:00','2026-11-01T09:09:50','MeetingEnded');`);
  return {...f,id,room};
}
