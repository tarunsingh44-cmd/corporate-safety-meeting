import assert from 'node:assert/strict';
export async function meetingReportFixture({request,sql,authClient},base=8700) {
  const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body.data;};
  sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (${base+1},'Report organizer','REP${base+1}','organizer@example.invalid','N'),(${base+2},'Report attendee','REP${base+2}','attendee@example.invalid','N'),(${base+3},'Uninvited organizer','REP${base+3}','outsider@example.invalid','N');
    INSERT INTO "ActionItemStatusMaster" ("StatusName","IsDeleted") SELECT 'Open','N' WHERE NOT EXISTS(SELECT 1 FROM "ActionItemStatusMaster" WHERE "StatusName"='Open');
    INSERT INTO "PriorityMaster" ("PriorityName","IsDeleted") SELECT 'High','N' WHERE NOT EXISTS(SELECT 1 FROM "PriorityMaster" WHERE "PriorityName"='High');
    INSERT INTO "AgendaStatusMaster" ("StatusName","IsDeleted") SELECT 'Pending','N' WHERE NOT EXISTS(SELECT 1 FROM "AgendaStatusMaster" WHERE "StatusName"='Pending');`);
  const password='Synthetic-report-password-2026!',clients=[];
  for(const [id,role] of [[base+1,'Organizer'],[base+2,'Employee'],[base+3,'Organizer']]) {
    ok(await request('accounts',{employeeId:id,username:'report-'+id,role,temporaryPassword:password}));
    sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
    const c=authClient();ok(await c.request('auth/session'));ok(await c.request('auth/login',{username:'report-'+id,password}));clients.push(c);
  }
  const [owner,member,outsider]=clients;
  const series=ok(await owner.request('MeetingSeries',{meetingCodePrefix:'REPORT'+base,title:'Inspection <script>alert(1)</script> & follow-up',meetingTypeId:21,meetingModeId:11,isRecurring:'N',isActive:'Y'}));
  const meeting=ok(await owner.request('MeetingOccurrence',{meetingSeriesId:series.meetingSeriesId,meetingCode:'REPORT-'+base,occurrenceDate:'2027-12-01',scheduledStartDateTime:'2027-12-01T09:00:00',scheduledEndDateTime:'2027-12-01T10:00:00',meetingStatusId:82}));
  const id=meeting.meetingOccurrenceId;
  const assignment=ok(await owner.request('MeetingParticipant',{meetingOccurrenceId:id,employeeId:base+2,participantRoleId:91,invitationStatusId:101,isRequired:'Y'}));
  ok(await owner.request('MeetingAgenda',{meetingOccurrenceId:id,sequenceNo:1,agendaTitle:'Inspection findings',estimatedMinutes:10}));
  ok(await member.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:id}));
  const minutes=ok(await owner.request('MeetingMinutes',{meetingOccurrenceId:id,summary:'Private draft <img src=x onerror=alert(1)>',decision:'Arrange training.\nKeep records.',discussion:'Unicode: Mira & team',conclusion:'Review next week.'}));
  sql(`INSERT INTO "MeetingActionItem" ("MeetingOccurrenceId","ActionDescription","AssignedToEmployeeId","TargetDate","PriorityId","ActionItemStatusId","CreatedBy","IsDeleted") VALUES
    (${id},E'  =HYPERLINK("https://example.invalid")\\nSecond line',${base+2},'2020-01-01',(SELECT "PriorityId" FROM "PriorityMaster" WHERE "PriorityName"='High' LIMIT 1),(SELECT "ActionItemStatusId" FROM "ActionItemStatusMaster" WHERE "StatusName"='Open' LIMIT 1),${base+1},'N');`);
  return {ok,id,owner,member,outsider,assignment,minutes,password};
}
