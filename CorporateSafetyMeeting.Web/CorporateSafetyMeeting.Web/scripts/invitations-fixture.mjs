import assert from 'node:assert/strict';
export async function invitationsFixture({request,sql,authClient}, base=5000) {
  const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body.data;};const password='Synthetic-invitations-password-2026!';
  sql(`INSERT INTO "InvitationStatusMaster" ("InvitationStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (104,'Declined','N'),(105,'Tentative','N'),(106,'Expired','N') ON CONFLICT DO NOTHING;
    INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (${base+1},'Asha Rao','INV${base+1}','asha@example.invalid','N'),(${base+2},'Mira Patel','INV${base+2}','mira@example.invalid','N'),(${base+3},'Daniel Lee','INV${base+3}','daniel@example.invalid','N'),(${base+4},'Other organizer','INV${base+4}','other@example.invalid','N'),(${base+5},'No login yet','INV${base+5}','offline@example.invalid','N');`);
  const clients=[];for(const [id,role] of [[base+1,'Organizer'],[base+2,'Employee'],[base+3,'Employee'],[base+4,'Organizer']]){
    ok(await request('accounts',{employeeId:id,username:'invites-'+id,role,temporaryPassword:password}));sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${id}`);
    const c=authClient();ok(await c.request('auth/session'));ok(await c.request('auth/login',{username:'invites-'+id,password}));clients.push(c);
  }
  const [owner,member,second,outsider]=clients;const series=ok(await owner.request('MeetingSeries',{meetingCodePrefix:'INV'+base,title:'Weekly safety briefing',meetingTypeId:21,meetingModeId:11,isRecurring:'N',isActive:'Y'}));
  let count=0;async function meeting(){const date='2028-02-'+String(++count).padStart(2,'0');const m=ok(await owner.request('MeetingOccurrence',{meetingSeriesId:series.meetingSeriesId,meetingCode:'INV-'+base+'-'+count,occurrenceDate:date,scheduledStartDateTime:date+'T09:00:00',scheduledEndDateTime:date+'T10:00:00',meetingStatusId:82,physicalLocation:'Safety training room'}));const participants=[];for(const [employeeId,participantRoleId] of [[base+2,91],[base+3,92],[base+5,92]])participants.push(ok(await owner.request('MeetingParticipant',{meetingOccurrenceId:m.meetingOccurrenceId,employeeId,participantRoleId,invitationStatusId:101,isRequired:'Y'})));return {...m,participants};}
  const initial=await meeting();const body=(m=initial,overrides={})=>({timeZone:'Asia/Kolkata',instructions:'Review the agenda before joining. Open the meeting room from meeting details.',participantIds:m.participants.slice(0,2).map(p=>p.meetingParticipantId),...overrides});
  const preview=(m=initial,overrides={})=>owner.request('invitations/occurrence/'+m.meetingOccurrenceId+'/preview',body(m,overrides));
  async function publish(m=initial,overrides={}){const p=ok(await preview(m,overrides));return owner.request('invitations/occurrence/'+m.meetingOccurrenceId+'/publish',{...body(m,overrides),previewToken:p.previewToken});}
  const inbox=async(c=member)=>ok(await c.request('inbox'));
  return {ok,password,owner,member,second,outsider,series,initial,meeting,body,preview,publish,inbox};
}
