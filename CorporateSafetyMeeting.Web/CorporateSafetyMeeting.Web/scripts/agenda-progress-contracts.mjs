import assert from 'node:assert/strict';
import {test} from 'node:test';
import {agendaFixture} from './agenda-fixture.mjs';
export function registerAgendaProgressTests(context){
  let f,meeting,first,second;
  const page=async(m=meeting,c=f.owner)=>f.ok(await c.request('MeetingAgenda/occurrence/'+m.meetingOccurrenceId));
  const row=async(item,c=f.owner)=>f.ok(await c.request('MeetingAgenda/'+item.meetingAgendaId));
  const progress=(item,action,note=null,c=f.owner)=>c.request('MeetingAgenda/'+item.meetingAgendaId+'/progress',{version:item.version,action,note});
  const history=(item,c=f.owner,beforeId)=>c.request('MeetingAgenda/'+item.meetingAgendaId+'/progress-history'+(beforeId?'?beforeId='+beforeId:''));
  async function fresh(){const m=await f.meeting();const item=f.ok(await f.owner.request('MeetingAgenda',f.body({meetingOccurrenceId:m.meetingOccurrenceId})));return {m,item};}
  test('agenda progress: existing masters drive permissions only after a valid meeting Start',async()=>{
    f=await agendaFixture(context,7000);
    context.sql(`INSERT INTO "AgendaStatusMaster" ("AgendaStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (154,'In Progress','N'),(155,'Skipped','N'),(156,'Deferred','N'); INSERT INTO "ParticipantRoleMaster" ("ParticipantRoleId","RoleName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (194,'Co Host','N') ON CONFLICT DO NOTHING;`);
    f.coHostId=Number(context.sql(`SELECT "ParticipantRoleId" FROM "ParticipantRoleMaster" WHERE "RoleName"='Co Host' AND "IsDeleted"='N' ORDER BY "ParticipantRoleId" LIMIT 1`));
    meeting=f.initial;first=f.ok(await f.owner.request('MeetingAgenda',f.body()));second=f.ok(await f.owner.request('MeetingAgenda',f.body({sequenceNo:2,agendaTitle:'Training priorities'})));
    assert.equal((await page()).canProgress,false);assert.equal((await progress(first,'start')).status,409);
    f.ok(await f.member.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:meeting.meetingOccurrenceId}));
    const p=await page();assert.equal(p.canEdit,false);assert.equal(p.canProgress,true);assert.deepEqual(p.progressActions[first.meetingAgendaId],['start','skip','defer']);assert.equal((await page(meeting,f.member)).canProgress,true);
  });
  test('agenda progress: Host/Co Host may lead but presenter and ordinary participant assignments cannot',async()=>{
    assert.equal((await f.outsider.request('MeetingAgenda/'+first.meetingAgendaId+'/progress',{version:first.version,action:'start'})).status,404);
    f.ok(await f.owner.request('MeetingParticipant',{meetingOccurrenceId:meeting.meetingOccurrenceId,employeeId:7003,participantRoleId:92,invitationStatusId:101,isRequired:'Y'}));
    assert.equal((await page(meeting,f.outsider)).canProgress,false);assert.equal((await progress(first,'start',null,f.outsider)).status,403);
    context.sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=${f.coHostId} WHERE "MeetingParticipantId"=${meeting.assignment.meetingParticipantId}`);
    assert.equal((await page(meeting,f.member)).canProgress,true);
    first=f.ok(await progress(first,'start','Opening the discussion.',f.member));assert.equal(first.modifiedBy,7002);
    assert.equal((await f.member.request('MeetingAgenda/'+first.meetingAgendaId,{...f.body(),version:first.version},'PUT')).status,403);
    context.sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=92 WHERE "MeetingParticipantId"=${meeting.assignment.meetingParticipantId}`);
    assert.equal((await progress(first,'complete',null,f.member)).status,403);
    context.sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingParticipantId"=${meeting.assignment.meetingParticipantId}`);
    assert.equal((await history(first,f.member)).status,404);
    context.sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='N',"ParticipantRoleId"=91 WHERE "MeetingParticipantId"=${meeting.assignment.meetingParticipantId}`);
  });
  test('agenda progress: payload validation, CSRF and versions prevent accidental or forged changes',async()=>{
    const endpoint='MeetingAgenda/'+first.meetingAgendaId+'/progress';
    for(const body of [{action:'complete'},{version:first.version,action:'invented'},{version:first.version,action:'complete',note:'x'.repeat(501)}])assert.equal((await f.owner.request(endpoint,body)).status,400);
    assert.equal((await f.owner.request(endpoint,{version:first.version,action:'complete'},'POST',{csrf:false})).status,403);
    assert.equal((await progress({...first,version:'1'},'complete')).status,409);
    assert.equal((await progress(first,'defer',' ')).status,400);
    const old=first;first=f.ok(await f.member.request(endpoint,{version:first.version,action:'complete',note:'  Safety observations covered.  ',changedBy:31,agendaStatusId:155}));assert.equal(first.statusName,'Completed');assert.equal(first.modifiedBy,7002);assert.equal(first.agendaTitle,old.agendaTitle);assert.equal(first.remarks,old.remarks);
    assert.equal((await progress(old,'complete')).status,409);assert.equal((await progress(first,'start')).status,409);assert.equal((await progress(second,'complete')).status,409);
    assert.ok(Math.abs(Date.now()-Date.parse(first.modifiedOn+'Z'))<10000);
  });
  test('agenda progress: skipped/deferred topics require reasons and reopen to Pending with retained history',async()=>{
    second=f.ok(await progress(second,'defer','  Need inspection results.  '));assert.equal(second.statusName,'Deferred');
    assert.equal((await progress(second,'start')).status,409);assert.equal((await progress(second,'reopen')).status,400);
    second=f.ok(await progress(second,'reopen','Results available.'));assert.equal(second.statusName,'Pending');
    second=f.ok(await progress(second,'skip','Covered in another briefing.'));assert.equal(second.statusName,'Skipped');
    const events=f.ok(await history(second,f.outsider)).items;assert.deepEqual(events.map(e=>e.toStatus),['Skipped','Pending','Deferred']);assert.equal(events[2].note,'Need inspection results.');assert.equal(events[0].changedByName,'Asha Rao');
    assert.equal(context.sql(`SELECT count(*) FROM "MeetingMinutes" WHERE "MeetingOccurrenceId"=${meeting.meetingOccurrenceId}`),'0');assert.equal(context.sql(`SELECT count(*) FROM "MeetingActionItem" WHERE "MeetingOccurrenceId"=${meeting.meetingOccurrenceId}`),'0');
  });
  test('agenda progress: concurrent starts on different topics permit only one In Progress',async()=>{
    first=f.ok(await progress(first,'reopen','Discuss further.'));second=f.ok(await progress(second,'reopen','Review the topic.'));
    const race=await Promise.all([progress(first,'start'),progress(second,'start')]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
    let p=await page();const started=p.items.find(x=>x.statusName==='In Progress'),pending=p.items.find(x=>x.statusName==='Pending');assert.equal(p.items.filter(x=>x.statusName==='In Progress').length,1);assert.equal(p.progressActions[pending.meetingAgendaId].includes('start'),false);
    f.ok(await progress(started,'complete'));f.ok(await progress(pending,'start'));first=await row(first);second=await row(second);
  });
  test('agenda progress: inactive, duplicate or unknown status data is read-only without inventing transitions',async()=>{
    const item=(await page()).items.find(x=>x.statusName==='In Progress');
    context.sql(`UPDATE "AgendaStatusMaster" SET "IsDeleted"='Y' WHERE "AgendaStatusId"=156`);
    try{assert.equal((await page()).canProgress,false);assert.equal((await progress(item,'complete')).status,409);}finally{context.sql(`UPDATE "AgendaStatusMaster" SET "IsDeleted"='N' WHERE "AgendaStatusId"=156`);}
    assert.throws(()=>context.sql(`INSERT INTO "AgendaStatusMaster" ("AgendaStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (157,'Completed','N')`),/unique constraint/);
    const other=(await page()).items.find(x=>x.meetingAgendaId!==item.meetingAgendaId);context.sql(`UPDATE "MeetingAgenda" SET "AgendaStatusId"=153 WHERE "MeetingAgendaId"=${other.meetingAgendaId}`);
    const legacy=await row(other);assert.deepEqual((await page()).progressActions[other.meetingAgendaId],[]);assert.equal((await progress(legacy,'reopen','Legacy correction')).status,409);
  });
  test('agenda progress: End races serialize and preserve unfinished topics without auto-completing',async()=>{
    const {m,item}=await fresh();f.ok(await f.owner.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:m.meetingOccurrenceId}));
    const [transition,end]=await Promise.all([progress(item,'start'),f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:m.meetingOccurrenceId})]);f.ok(end);assert.ok([200,409].includes(transition.status));
    const saved=await row(item);assert.equal(saved.statusName,transition.status===200?'In Progress':'Pending');assert.equal((await page(m)).canProgress,false);assert.equal((await progress(saved,'complete')).status,409);
    assert.equal((await history(item,f.member)).status,200);
  });
  test('agenda progress: invalid lifecycle clocks and removed topics cannot be changed',async()=>{
    const {m,item}=await fresh();let current=item;
    for(const state of [82,84,85,86,83]){
      context.sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=${state},"ActualStartDateTime"=NULL WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);
      assert.equal((await page(m)).canProgress,false);assert.equal((await progress(current,'start')).status,409);
    }
    context.sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=83,"ActualStartDateTime"=timezone('UTC',now())+interval '1 day' WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);assert.equal((await progress(current,'start')).status,409);
    context.sql(`UPDATE "MeetingOccurrence" SET "ActualStartDateTime"=timezone('UTC',now())-interval '1 minute' WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}; UPDATE "MeetingAgenda" SET "IsDeleted"='Y' WHERE "MeetingAgendaId"=${item.meetingAgendaId}`);current=await row(item);assert.equal((await progress(current,'start')).status,409);assert.equal((await history(item,f.member)).status,404);assert.equal((await history(item)).status,200);
  });
  test('agenda progress: history pages retain all transitions, omit planning events and enforce membership',async()=>{
    const {m,item}=await fresh();assert.deepEqual(f.ok(await history(item)).items,[]);f.ok(await f.owner.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:m.meetingOccurrenceId}));let current=item;
    for(let i=0;i<12;i++){current=f.ok(await progress(current,'skip','Reason '+i));current=f.ok(await progress(current,'reopen','Review '+i));}
    const h=f.ok(await history(item,f.member));assert.equal(h.items.length,20);assert.ok(h.nextBeforeId);const next=f.ok(await history(item,f.member,h.nextBeforeId));assert.equal(next.items.length,4);assert.equal(next.nextBeforeId,null);assert.equal(new Set([...h.items,...next.items].map(e=>e.auditId)).size,24);
    assert.equal((await f.member.request('MeetingAgenda/'+item.meetingAgendaId+'/progress-history?beforeId=0')).status,400);
    assert.equal((await history(item,f.outsider)).status,404);assert.equal((await context.authClient().request('MeetingAgenda/'+item.meetingAgendaId+'/progress-history')).status,401);
  });
  test('agenda progress: audit failure rolls the topic and its version back atomically',async()=>{
    const {m,item}=await fresh();f.ok(await f.owner.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:m.meetingOccurrenceId}));
    context.sql(`CREATE FUNCTION fail_agenda_progress() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."EntityName"='MeetingAgenda' AND NEW."EntityId"=${item.meetingAgendaId} AND NEW."ActionType"='AgendaDiscussionStarted' THEN RAISE EXCEPTION 'Synthetic agenda audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER agenda_progress_failure BEFORE INSERT ON "MeetingAuditLog" FOR EACH ROW EXECUTE FUNCTION fail_agenda_progress();`);
    try{assert.equal((await progress(item,'start')).status,500);const saved=await row(item);assert.equal(saved.statusName,'Pending');assert.equal(saved.version,item.version);assert.equal(saved.modifiedOn,item.modifiedOn);}
    finally{context.sql('DROP TRIGGER agenda_progress_failure ON "MeetingAuditLog"; DROP FUNCTION fail_agenda_progress();');}
    const saved=f.ok(await progress(item,'start'));assert.equal(saved.statusName,'In Progress');assert.equal(f.ok(await history(item)).items.length,1);
  });
}
