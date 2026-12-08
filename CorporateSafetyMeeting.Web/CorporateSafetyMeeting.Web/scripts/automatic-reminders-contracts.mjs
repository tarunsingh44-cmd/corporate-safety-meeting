import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {invitationsFixture} from './invitations-fixture.mjs';

export function registerAutomaticReminderTests(context){
  let f;
  const route=m=>'invitations/occurrence/'+m.meetingOccurrenceId+'/automatic-reminders';
  const row=id=>JSON.parse(context.sql(`SELECT row_to_json(r) FROM "MeetingAutomaticReminder" r WHERE "Id"=${id}`));
  const due=id=>context.sql(`UPDATE "MeetingAutomaticReminder" SET "DueOn"=timezone('UTC',clock_timestamp())-interval '1 second' WHERE "Id"=${id}`);
  const count=id=>Number(context.sql(`SELECT count(*) FROM "MeetingNotification" WHERE "MessageKey"='AutomaticReminder:${id}'`));
  async function until(check){for(let i=0;i<120;i++){const value=await check();if(value)return value;await delay(100);}throw new Error('Automatic reminder worker did not reach the expected state.');}
  const finished=id=>until(()=>row(id).State!=='Scheduled'?row(id):null);
  async function schedule(m){const publication=f.ok(await f.publish(m));const job=f.ok(await f.owner.request(route(m),{invitationId:publication.invitationId,minutesBefore:60}));return {m,publication,job};}

  test('automatic reminders: schema is repeatable and publication does not opt anyone into scheduling',async()=>{
    context.sql(readFileSync('../../CorporateSafetyMeeting.API/CorporateSafetyMeeting.API/Database/005-automatic-reminders.sql','utf8'));
    f=await invitationsFixture(context,6000);f.ok(await f.publish());
    assert.deepEqual(f.ok(await f.owner.request('invitations/occurrence/'+f.initial.meetingOccurrenceId)).automaticReminders,[]);
    assert.equal(context.sql('SELECT count(*) FROM "MeetingAutomaticReminder"'),'0');
  });
  test('automatic reminders: ownership, CSRF, limits and current invitation checks protect scheduling',async()=>{
    const m=f.initial,publication=f.ok(await f.publish(m)),body={invitationId:publication.invitationId,minutesBefore:60};
    assert.equal((await f.member.request(route(m),body)).status,403);assert.equal((await f.outsider.request(route(m),body)).status,404);
    assert.equal((await f.owner.request(route(m),body,'POST',{csrf:false})).status,403);
    for(const minutesBefore of [0,10081,1.5])assert.equal((await f.owner.request(route(m),{...body,minutesBefore})).status,400);
    assert.equal((await f.owner.request(route(m),{...body,invitationId:999999})).status,409);
    const job=f.ok(await f.owner.request(route(m),body));assert.equal(job.dueOn,'2028-02-01T02:30:00');assert.equal(job.state,'Scheduled');assert.equal(count(job.id),0);
    assert.equal((await f.owner.request(route(m),body)).status,409);
    const saved=f.ok(await f.owner.request(route(m),{...body,minutesBefore:15,version:job.version}));assert.notEqual(saved.version,job.version);
    const race=await Promise.all([f.owner.request(route(m),{...body,version:saved.version}),f.owner.request(route(m)+'/'+saved.id+'/cancel',{version:saved.version})]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
    const latest=f.ok(await f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId)).automaticReminders[0];
    if(latest.state==='Scheduled')f.ok(await f.owner.request(route(m)+'/'+latest.id+'/cancel',{version:latest.version}));
    const cancelled=f.ok(await f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId)).automaticReminders[0];assert.equal(cancelled.state,'Cancelled');
    due(cancelled.id);assert.equal(count(cancelled.id),0);
    const refreshed=f.ok(await f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId)).automaticReminders[0];
    const resumed=f.ok(await f.owner.request(route(m),{...body,version:refreshed.version}));assert.equal(resumed.state,'Scheduled');
  });
  test('automatic reminders: elapsed reminder times cannot be scheduled',async()=>{
    const m=await f.meeting();const start=new Date(Date.now()+30*60000).toISOString().slice(0,19),end=new Date(Date.now()+90*60000).toISOString().slice(0,19);
    f.ok(await f.owner.request('MeetingOccurrence/RescheduleMeeting',{meetingOccurrenceId:m.meetingOccurrenceId,scheduledStartDateTime:start,scheduledEndDateTime:end}));
    context.sql(`UPDATE "MeetingOccurrence" SET "TimeZone"='UTC' WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);const p=f.ok(await f.publish(m));assert.equal((await f.owner.request(route(m),{invitationId:p.invitationId,minutesBefore:60})).status,409);
    assert.equal((await f.owner.request(route(m),{invitationId:p.invitationId,minutesBefore:15})).status,200);
  });
  test('automatic reminders: delivery preserves RSVP/read receipts and excludes declined people',async()=>{
    const {m,job}=await schedule(await f.meeting());
    for(const [client,response] of [[f.member,'Accepted'],[f.second,'Declined']]){const message=(await f.inbox(client)).items.find(x=>x.meetingOccurrenceId===m.meetingOccurrenceId);f.ok(await client.request('inbox/'+message.id+'/respond',{version:message.version,response}));}
    due(job.id);const result=await finished(job.id);assert.equal(result.State,'Delivered');assert.equal(result.DeliveredCount,1);assert.equal(count(job.id),1);
    const message=(await f.inbox()).items.find(x=>x.meetingOccurrenceId===m.meetingOccurrenceId&&x.kind==='Reminder');assert.equal(message.response,'Accepted');assert.equal(message.readOn,null);assert.match(message.note,/Automatic/);
    assert.equal((await f.inbox(f.second)).items.some(x=>x.meetingOccurrenceId===m.meetingOccurrenceId&&x.kind==='Reminder'),false);
    assert.equal(context.sql(`SELECT count(*) FROM "MeetingAuditLog" WHERE "EntityName"='MeetingAutomaticReminder' AND "EntityId"=${job.id} AND "ActionType"='ReminderDelivered'`),'1');
    const finalVersion=f.ok(await f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId)).automaticReminders[0].version;
    assert.equal((await f.owner.request(route(m),{invitationId:job.invitationId,minutesBefore:10,version:finalVersion})).status,409);
  });
  test('automatic reminders: disabled accounts, removed assignments and inactive participant roles receive nothing',async()=>{
    for(const kind of ['disabled','removed','role']){
      const {m,job}=await schedule(await f.meeting());
      if(kind==='disabled')context.sql('UPDATE "AppAccount" SET "Enabled"=false WHERE "EmployeeId" IN (6002,6003)');
      if(kind==='removed')context.sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);
      if(kind==='role')context.sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=93 WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);
      due(job.id);const result=await finished(job.id);assert.equal(result.State,'Skipped');assert.match(result.Result,/eligible recipients/);assert.equal(count(job.id),0);
      if(kind==='disabled')context.sql('UPDATE "AppAccount" SET "Enabled"=true WHERE "EmployeeId" IN (6002,6003)');
    }
  });
  test('automatic reminders: changed, replaced, cancelled and started meetings are skipped',async()=>{
    for(const change of ['rescheduled','replaced','cancelled','started']){
      const {m,job}=await schedule(await f.meeting());
      if(change==='rescheduled')f.ok(await f.owner.request('MeetingOccurrence/RescheduleMeeting',{meetingOccurrenceId:m.meetingOccurrenceId,scheduledStartDateTime:'2028-04-01T09:00:00',scheduledEndDateTime:'2028-04-01T10:00:00'}));
      if(change==='replaced')f.ok(await f.publish(m,{instructions:'Revised instructions'}));
      if(change==='cancelled')f.ok(await f.owner.request('MeetingOccurrence/CancelMeeting',{meetingOccurrenceId:m.meetingOccurrenceId,cancellationReason:'Training cancellation.'}));
      if(change==='started')f.ok(await f.member.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:m.meetingOccurrenceId}));
      due(job.id);assert.equal((await finished(job.id)).State,'Skipped');assert.equal(count(job.id),0);
    }
  });
  test('automatic reminders: disabled scheduling manager or inactive series revokes queued delivery',async()=>{
    for(const change of ['manager','series']){
      const {job}=await schedule(await f.meeting());
      if(change==='manager')context.sql('UPDATE "AppAccount" SET "Role"=\'Employee\' WHERE "EmployeeId"=6001');
      else context.sql(`UPDATE "MeetingSeries" SET "IsActive"='N' WHERE "MeetingSeriesId"=${f.series.meetingSeriesId}`);
      due(job.id);assert.equal((await finished(job.id)).State,'Skipped');assert.equal(count(job.id),0);
      if(change==='manager')context.sql('UPDATE "AppAccount" SET "Role"=\'Organizer\' WHERE "EmployeeId"=6001');
      else context.sql(`UPDATE "MeetingSeries" SET "IsActive"='Y' WHERE "MeetingSeriesId"=${f.series.meetingSeriesId}`);
    }
  });
  test('automatic reminders: restart catches up once before start and skips expired meeting times',async()=>{
    const catchup=await schedule(await f.meeting()),expired=await schedule(await f.meeting());
    await context.restart(async()=>{
      due(catchup.job.id);due(expired.job.id);
      // Advance the stored UTC start past the due job to simulate downtime across the start boundary.
      context.sql(`UPDATE "MeetingInvitation" SET "Snapshot"=jsonb_set("Snapshot",'{startUtc}',to_jsonb('2020-01-01T00:00:00Z'::text)) WHERE "Id"=${expired.job.invitationId}`);
    });
    assert.equal((await finished(catchup.job.id)).DeliveredCount,2);assert.equal((await finished(expired.job.id)).State,'Skipped');assert.match(row(expired.job.id).Result,/start has passed/);assert.equal(count(expired.job.id),0);
    f.ok(await f.owner.request('auth/session'));assert.equal(f.ok(await f.owner.request('invitations/occurrence/'+catchup.m.meetingOccurrenceId)).automaticReminders[0].state,'Delivered');
  });
  test('automatic reminders: two API workers deliver only once and manual reminders remain separate',async()=>{
    const {m,job}=await schedule(await f.meeting());
    await context.withSecondWorker(async()=>{due(job.id);assert.equal((await finished(job.id)).DeliveredCount,2);});
    assert.equal(count(job.id),2);assert.equal(context.sql(`SELECT count(*) FROM "MeetingAuditLog" WHERE "EntityName"='MeetingAutomaticReminder' AND "EntityId"=${job.id} AND "ActionType"='ReminderDelivered'`),'1');
    f.ok(await f.owner.request('invitations/occurrence/'+m.meetingOccurrenceId+'/remind',{invitationId:job.invitationId}));
    assert.equal((await f.inbox()).items.filter(x=>x.meetingOccurrenceId===m.meetingOccurrenceId&&x.kind==='Reminder').length,2);
  });
  test('automatic reminders: failed audit rolls delivery back and a later worker pass retries successfully',async()=>{
    const {job}=await schedule(await f.meeting());
    context.sql(`CREATE SEQUENCE reminder_failure_probe; CREATE FUNCTION fail_reminder_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."EntityName"='MeetingAutomaticReminder' AND NEW."EntityId"=${job.id} AND NEW."ActionType"='ReminderDelivered' THEN PERFORM nextval('reminder_failure_probe'); RAISE EXCEPTION 'Synthetic retry test'; END IF; RETURN NEW; END $$; CREATE TRIGGER reminder_failure BEFORE INSERT ON "MeetingAuditLog" FOR EACH ROW EXECUTE FUNCTION fail_reminder_audit();`);
    try{due(job.id);await until(()=>context.sql('SELECT is_called FROM reminder_failure_probe')==='t');assert.equal(row(job.id).State,'Scheduled');assert.equal(count(job.id),0);}
    finally{context.sql('DROP TRIGGER reminder_failure ON "MeetingAuditLog"; DROP FUNCTION fail_reminder_audit(); DROP SEQUENCE reminder_failure_probe;');}
    assert.equal((await finished(job.id)).State,'Delivered');assert.equal(count(job.id),2);
  });
}
