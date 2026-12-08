import assert from 'node:assert/strict';
export async function actionsFixture({request,sql,authClient}) {
  const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body.data;};
  const password='Synthetic-actions-password-2026!';
  sql(`INSERT INTO "ActionItemStatusMaster" ("ActionItemStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (201,'Open','N'),(202,'In Progress','N'),(203,'Completed','N'),(204,'Cancelled','N'),(205,'Overdue','N'),(206,'Retired','Y');
    INSERT INTO "PriorityMaster" ("PriorityId","PriorityName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (211,'Medium','N'),(212,'High','N'),(213,'Retired','Y');
    INSERT INTO "AgendaStatusMaster" ("AgendaStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (151,'Pending','N') ON CONFLICT DO NOTHING;
    INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (4001,'Asha Rao','ACT4001','asha@example.invalid','N'),(4002,'Mira Patel','ACT4002','mira@example.invalid','N'),(4003,'Daniel Lee','ACT4003','daniel@example.invalid','N'),(4004,'Other organizer','ACT4004','other@example.invalid','N'),(4005,'Offline attendee','ACT4005','offline@example.invalid','N'),(4006,'Archived attendee','ACT4006','archived@example.invalid','Y');`);
  const clients=[];
  for(const [id,role] of [[4001,'Organizer'],[4002,'Employee'],[4003,'Employee'],[4004,'Organizer']]) {
    ok(await request('accounts',{employeeId:id,username:'actions-'+id,role,temporaryPassword:password}));sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
    const c=authClient();ok(await c.request('auth/session'));ok(await c.request('auth/login',{username:'actions-'+id,password}));clients.push(c);
  }
  const [owner,member,second,outsider]=clients;
  const series=ok(await owner.request('MeetingSeries',{meetingCodePrefix:'ACTIONS',title:'Safety follow-up briefing',meetingTypeId:21,meetingModeId:11,isRecurring:'N',isActive:'Y'}));
  let n=0;
  async function meeting(start=true) {
    const date='2028-01-'+String(++n).padStart(2,'0');
    const m=ok(await owner.request('MeetingOccurrence',{meetingSeriesId:series.meetingSeriesId,meetingCode:'ACT-'+n,occurrenceDate:date,scheduledStartDateTime:date+'T09:00:00',scheduledEndDateTime:date+'T10:00:00',meetingStatusId:82}));
    const assignments=[];
    for(const [employeeId,participantRoleId] of [[4002,91],[4003,92],[4005,92]]) assignments.push(ok(await owner.request('MeetingParticipant',{meetingOccurrenceId:m.meetingOccurrenceId,employeeId,participantRoleId,invitationStatusId:101,isRequired:'Y'})));
    const agenda=ok(await owner.request('MeetingAgenda',{meetingOccurrenceId:m.meetingOccurrenceId,sequenceNo:1,agendaTitle:'Review training needs',estimatedMinutes:10}));
    if(start)ok(await member.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:m.meetingOccurrenceId}));
    return {...m,assignments,agenda};
  }
  const initial=await meeting();
  const body=(overrides={})=>({meetingOccurrenceId:initial.meetingOccurrenceId,meetingAgendaId:initial.agenda.meetingAgendaId,actionDescription:'Arrange a refresher briefing for the next shift.',assignedToEmployeeId:4002,targetDate:'2026-11-20',priorityId:212,...overrides});
  const create=async(overrides={})=>ok(await owner.request('MeetingActionItem',body(overrides)));
  const transition=(c,item,action,note='Verified the follow-up work.')=>c.request('MeetingActionItem/'+item.meetingActionItemId+'/transition',{version:item.version,action,note});
  return {ok,password,owner,member,second,outsider,series,initial,meeting,body,create,transition};
}
