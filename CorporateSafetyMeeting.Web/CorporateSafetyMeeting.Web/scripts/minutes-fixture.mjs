import assert from 'node:assert/strict';
export async function minutesFixture({ request, sql, authClient }) {
  const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body.data;};
  const password='Synthetic-minutes-password-2026!';
  sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (3001,'Asha Rao','MIN3001','asha@example.invalid','N'),(3002,'Mira Patel','MIN3002','mira@example.invalid','N'),(3003,'Other organizer','MIN3003','other@example.invalid','N');`);
  const clients=[];
  for(const [id,role] of [[3001,'Organizer'],[3002,'Employee'],[3003,'Organizer']]){
    ok(await request('accounts',{employeeId:id,username:'minutes-'+id,role,temporaryPassword:password}));
    sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
    const c=authClient();ok(await c.request('auth/session'));ok(await c.request('auth/login',{username:'minutes-'+id,password}));clients.push(c);
  }
  const [owner,member,outsider]=clients;
  const series=ok(await owner.request('MeetingSeries',{meetingCodePrefix:'MINUTES',title:'Safety briefing minutes',meetingTypeId:21,meetingModeId:11,isRecurring:'N',isActive:'Y'}));
  let count=0;
  async function meeting(start=true){
    const date='2027-12-'+String(++count).padStart(2,'0');
    const m=ok(await owner.request('MeetingOccurrence',{meetingSeriesId:series.meetingSeriesId,meetingCode:'MIN-'+count,occurrenceDate:date,scheduledStartDateTime:date+'T09:00:00',scheduledEndDateTime:date+'T10:00:00',meetingStatusId:82}));
    const assignment=ok(await owner.request('MeetingParticipant',{meetingOccurrenceId:m.meetingOccurrenceId,employeeId:3002,participantRoleId:91,invitationStatusId:101,isRequired:'Y'}));
    if(start)ok(await member.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:m.meetingOccurrenceId}));
    return {...m,assignment};
  }
  const initial=await meeting();
  const body=(changes={})=>({meetingOccurrenceId:initial.meetingOccurrenceId,summary:'Reviewed the inspection findings.',discussion:'The team discussed housekeeping and refresher training.',decision:'Arrange a refresher briefing before the next shift.',conclusion:'Review progress at the next safety meeting.',...changes});
  return {ok,password,owner,member,outsider,series,meeting,initial,body};
}
