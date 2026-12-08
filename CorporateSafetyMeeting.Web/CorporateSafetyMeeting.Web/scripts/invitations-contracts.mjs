import assert from 'node:assert/strict';import {test} from 'node:test';import {readFileSync} from 'node:fs';import {invitationsFixture} from './invitations-fixture.mjs';
export function registerInvitationTests(context){
  let f;
  test('invitations: additive schema is repeatable and previews confirm time zone without delivering',async()=>{
    context.sql(readFileSync('../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API/Database/004-meeting-invitations.sql','utf8'));
    f=await invitationsFixture(context);const page=f.ok(await f.owner.request('invitations/occurrence/'+f.initial.meetingOccurrenceId));assert.equal(page.people.length,3);assert.equal(page.people.filter(p=>p.eligible).length,2);
    const preview=f.ok(await f.preview());assert.match(preview.previewToken,/^[A-F0-9]{64}$/);assert.equal(preview.snapshot.startUtc,'2028-02-01T03:30:00Z');assert.equal(preview.snapshot.timeZone,'Asia/Kolkata');
    assert.equal((await f.inbox()).items.length,0);assert.equal(context.sql('SELECT COUNT(*) FROM "MeetingInvitation"'),'0');
  });
  test('invitations: the stored meeting time zone is used, whatever zone the request sends',async()=>{
    const typed=f.ok(await f.preview(f.initial,{timeZone:'America/New_York'}));assert.equal(typed.snapshot.timeZone,'Asia/Kolkata');assert.equal(typed.snapshot.startUtc,'2028-02-01T03:30:00Z');
    context.sql(`UPDATE "MeetingOccurrence" SET "TimeZone"='Europe/London' WHERE "MeetingOccurrenceId"=${f.initial.meetingOccurrenceId}`);
    const london=f.ok(await f.preview());assert.equal(london.snapshot.timeZone,'Europe/London');assert.equal(london.snapshot.startUtc,'2028-02-01T09:00:00Z');
    context.sql(`UPDATE "MeetingOccurrence" SET "TimeZone"='Asia/Kolkata' WHERE "MeetingOccurrenceId"=${f.initial.meetingOccurrenceId}`);
  });
  test('invitations: invalid recipients/text, forged preview and CSRF cannot publish',async()=>{
    for(const changes of [{instructions:'x'.repeat(2001)},{participantIds:[]},{participantIds:[0]},{participantIds:[f.initial.participants[0].meetingParticipantId,f.initial.participants[0].meetingParticipantId]},{participantIds:[f.initial.participants[2].meetingParticipantId]}])
      assert.equal((await f.preview(f.initial,changes)).status,400,JSON.stringify(changes));
    const other=await f.meeting();assert.equal((await f.preview(f.initial,{participantIds:[other.participants[0].meetingParticipantId]})).status,400);
    assert.equal((await f.owner.request('invitations/occurrence/'+f.initial.meetingOccurrenceId+'/publish',{...f.body(),previewToken:'A'.repeat(64)})).status,409);
    assert.equal((await f.owner.request('invitations/occurrence/'+f.initial.meetingOccurrenceId+'/preview',f.body(),'POST',{csrf:false})).status,403);
  });
  test('invitations: only the series owner/admin manages; each inbox is private even from other planners',async()=>{
    for(const c of [f.member,f.second])assert.equal((await c.request('invitations/occurrence/'+f.initial.meetingOccurrenceId)).status,403);
    assert.equal((await f.outsider.request('invitations/occurrence/'+f.initial.meetingOccurrenceId)).status,404);
    const sent=f.ok(await f.publish());assert.equal(sent.published,2);assert.equal(sent.revision,1);
    const message=(await f.inbox()).items[0];assert.equal(message.kind,'Invitation');assert.equal(message.response,'Pending');assert.equal(message.canRespond,true);
    for(const c of [f.second,f.outsider,{request:context.request}]){assert.equal((await c.request('inbox/'+message.id)).status,404);assert.equal((await c.request('inbox/'+message.id+'/read',{})).status,404);assert.equal((await c.request('inbox/'+message.id+'/respond',{version:message.version,response:'Accepted'})).status,404);}
    assert.match((await f.member.request('inbox')).headers.get('cache-control'),/no-store/);
  });
  test('invitations: read receipts are idempotent and never imply acceptance; response versions reject stale edits',async()=>{
    const initial=(await f.inbox()).items[0];f.ok(await f.member.request('inbox/'+initial.id+'/read',{}));const read=f.ok(await f.member.request('inbox/'+initial.id));
    assert.equal(read.response,'Pending');assert.equal(read.version,initial.version);assert.ok(read.readOn);f.ok(await f.member.request('inbox/'+initial.id+'/read',{}));assert.equal(f.ok(await f.member.request('inbox/'+initial.id)).readOn,read.readOn);
    const accepted=f.ok(await f.member.request('inbox/'+read.id+'/respond',{version:read.version,response:'Accepted'}));assert.equal(accepted.response,'Accepted');assert.ok(accepted.respondedOn);
    assert.equal((await f.member.request('inbox/'+read.id+'/respond',{version:read.version,response:'Declined'})).status,409);
    assert.equal((await f.member.request('inbox/'+read.id+'/respond',{version:accepted.version,response:'Expired'})).status,400);
    const p=f.ok(await f.owner.request('MeetingParticipant/'+f.initial.participants[0].meetingParticipantId));assert.equal(p.invitationStatusName,'Accepted');
    assert.equal((await f.owner.request('MeetingParticipant/'+p.meetingParticipantId,{meetingOccurrenceId:p.meetingOccurrenceId,employeeId:p.employeeId,participantRoleId:p.participantRoleId,invitationStatusId:101,isRequired:'Y'},'PUT')).status,409);
    assert.equal(context.sql('SELECT COUNT(*) FROM "MeetingAuditLog" WHERE "EntityName"=\'MeetingInvitationRecipient\''),'1');
  });
  test('invitations: republishing unchanged content preserves responses and does not duplicate delivery',async()=>{
    const before=(await f.inbox()).items.length;const sent=f.ok(await f.publish());assert.equal(sent.published,0);assert.equal(sent.alreadyPublished,2);assert.equal((await f.inbox()).items.length,before);assert.equal((await f.inbox()).items[0].response,'Accepted');
    const m=f.ok(await f.owner.request('MeetingOccurrence/'+f.initial.meetingOccurrenceId));
    f.ok(await f.owner.request('MeetingOccurrence/'+m.meetingOccurrenceId,{meetingSeriesId:m.meetingSeriesId,meetingCode:m.meetingCode,occurrenceDate:m.occurrenceDate,scheduledStartDateTime:m.scheduledStartDateTime,scheduledEndDateTime:m.scheduledEndDateTime,meetingStatusId:m.meetingStatusId,physicalLocation:m.physicalLocation,meetingLink:m.meetingLink},'PUT'));
    assert.equal((await f.inbox()).items.length,before,'Saving unchanged occurrence details must not send a change notice');
    const p=f.ok(await f.preview());context.sql(`UPDATE "MeetingOccurrence" SET "PhysicalLocation"='Changed room' WHERE "MeetingOccurrenceId"=${f.initial.meetingOccurrenceId}`);
    assert.equal((await f.owner.request('invitations/occurrence/'+f.initial.meetingOccurrenceId+'/publish',{...f.body(),previewToken:p.previewToken})).status,409);
    context.sql(`UPDATE "MeetingOccurrence" SET "PhysicalLocation"='Safety training room' WHERE "MeetingOccurrenceId"=${f.initial.meetingOccurrenceId}`);
  });
  test('invitations: manual reminders are deduplicated per UTC day and skip declined recipients',async()=>{
    let message=(await f.inbox(f.second)).items[0];f.ok(await f.second.request('inbox/'+message.id+'/respond',{version:message.version,response:'Declined'}));
    const page=f.ok(await f.owner.request('invitations/occurrence/'+f.initial.meetingOccurrenceId));const path='invitations/occurrence/'+f.initial.meetingOccurrenceId+'/remind';
    assert.equal(f.ok(await f.owner.request(path,{invitationId:page.invitationId})).published,1);assert.equal(f.ok(await f.owner.request(path,{invitationId:page.invitationId})).published,0);
    assert.equal((await f.inbox()).items[0].kind,'Reminder');assert.equal((await f.inbox(f.second)).items[0].kind,'Invitation');
  });
  test('invitations: rescheduling retains original content, adds change notices and requires a revised invitation',async()=>{
    const m=f.initial;f.ok(await f.owner.request('MeetingOccurrence/RescheduleMeeting',{meetingOccurrenceId:m.meetingOccurrenceId,scheduledStartDateTime:'2028-03-01T11:00:00',scheduledEndDateTime:'2028-03-01T12:00:00',physicalLocation:'New safety room'}));
    const changed=(await f.inbox()).items[0];assert.equal(changed.kind,'Changed');assert.equal(changed.canRespond,false);assert.equal(changed.snapshot.localStart,'2028-02-01T09:00:00');
    const old=f.ok(await f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId));assert.equal(old.current,false);assert.equal(old.canRemind,false);
    assert.equal((await f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId+'/remind',{invitationId:old.invitationId})).status,409);
    const sent=f.ok(await f.publish());assert.equal(sent.revision,2);assert.equal(sent.published,2);
    const current=(await f.inbox()).items[0];assert.equal(current.response,'Pending');assert.equal(current.canRespond,true);assert.equal(current.snapshot.localStart,'2028-03-01T11:00:00');
    assert.equal((await f.member.request('inbox/'+changed.id+'/respond',{version:changed.version,response:'Accepted'})).status,409);
  });
  test('invitations: cancellation notification and lifecycle changes commit together, with responses closed',async()=>{
    f.ok(await f.owner.request('MeetingOccurrence/CancelMeeting',{meetingOccurrenceId:f.initial.meetingOccurrenceId,cancellationReason:'Training venue unavailable.'}));
    const cancelled=(await f.inbox()).items[0];assert.equal(cancelled.kind,'Cancelled');assert.equal(cancelled.note,'Training venue unavailable.');assert.equal(cancelled.canRespond,false);
    assert.equal((await f.member.request('inbox/'+cancelled.id+'/respond',{version:cancelled.version,response:'Accepted'})).status,409);assert.equal((await f.preview()).status,409);
    assert.equal((await f.inbox(f.second)).items[0].kind,'Cancelled');
  });
  test('invitations: stale roster/account previews and removed membership cannot leak or deliver messages',async()=>{
    const m=await f.meeting();const preview=f.ok(await f.preview(m));
    context.sql('UPDATE "AppAccount" SET "Enabled"=false WHERE "EmployeeId"=5003');
    assert.equal((await f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId+'/publish',{...f.body(m),previewToken:preview.previewToken})).status,400);
    context.sql('UPDATE "AppAccount" SET "Enabled"=true WHERE "EmployeeId"=5003');
    f.ok(await f.publish(m));const message=(await f.inbox()).items.find(x=>x.meetingOccurrenceId===m.meetingOccurrenceId);
    context.sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingParticipantId"=${m.participants[0].meetingParticipantId}`);
    assert.equal((await f.member.request('inbox/'+message.id)).status,404);assert.equal((await f.inbox()).items.some(x=>x.id===message.id),false);
    assert.equal((await f.member.request('inbox/'+message.id+'/respond',{version:message.version,response:'Accepted'})).status,404);
  });
  test('invitations: concurrent publication and response races retain one result, and start closes RSVP',async()=>{
    const m=await f.meeting(),preview=f.ok(await f.preview(m));const body={...f.body(m),previewToken:preview.previewToken};
    const race=await Promise.all([f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId+'/publish',body),f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId+'/publish',body)]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
    const message=(await f.inbox()).items.find(x=>x.meetingOccurrenceId===m.meetingOccurrenceId);
    const responses=await Promise.all(['Accepted','Tentative'].map(response=>f.member.request('inbox/'+message.id+'/respond',{version:message.version,response})));assert.deepEqual(responses.map(x=>x.status).sort(),[200,409]);
    f.ok(await f.member.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:m.meetingOccurrenceId}));const closed=f.ok(await f.member.request('inbox/'+message.id));assert.equal(closed.canRespond,false);assert.equal((await f.member.request('inbox/'+closed.id+'/respond',{version:closed.version,response:'Declined'})).status,409);
  });
  test('invitations: invalid/ambiguous local times and past starts fail before publication',async()=>{
    const m=await f.meeting();for(const [start,end,zone,status] of [['2028-03-12T02:10:00','2028-03-12T02:40:00','America/New_York',400],['2028-11-05T01:10:00','2028-11-05T01:40:00','America/New_York',400],['2020-01-01T09:00:00','2020-01-01T10:00:00','Asia/Kolkata',409]]){
      context.sql(`UPDATE "MeetingOccurrence" SET "ScheduledStartDateTime"='${start}',"ScheduledEndDateTime"='${end}',"TimeZone"='${zone}' WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);
      assert.equal((await f.preview(m)).status,status);
    }
  });
  test('invitations: inbox pagination retains all messages with disjoint cursors',async()=>{
    const m=await f.meeting();for(let i=0;i<22;i++)f.ok(await f.publish(m,{instructions:'Revision '+i,participantIds:[m.participants[0].meetingParticipantId]}));
    const first=await f.inbox();assert.equal(first.items.length,20);assert.ok(first.nextBeforeId);const second=f.ok(await f.member.request('inbox?beforeId='+first.nextBeforeId));assert.ok(second.items.length>0);assert.equal(new Set([...first.items,...second.items].map(x=>x.id)).size,first.items.length+second.items.length);
    assert.equal((await f.member.request('inbox?beforeId=0')).status,400);
  });
}
