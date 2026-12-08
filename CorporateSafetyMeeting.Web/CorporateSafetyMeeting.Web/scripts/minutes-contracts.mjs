import assert from 'node:assert/strict';
import {test} from 'node:test';
import {minutesFixture} from './minutes-fixture.mjs';

export function registerMinutesTests(context){
  let f,record,originalFinal;const {request,sql,authClient}=context;
  const page=async(client=f.owner,id=f.initial.meetingOccurrenceId)=>f.ok(await client.request('MeetingMinutes/occurrence/'+id));
  const get=async()=>f.ok(await f.owner.request('MeetingMinutes/'+record.meetingMinutesId));
  const history=async()=>f.ok(await f.owner.request('MeetingMinutes/occurrence/'+f.initial.meetingOccurrenceId+'/history'));
  test('minutes: an active meeting accepts one private draft with trusted identity and UTC clocks',async()=>{
    f=await minutesFixture(context);assert.equal((await page()).canEdit,true);assert.equal((await page()).minutes,null);
    record=f.ok(await f.owner.request('MeetingMinutes',f.body({summary:'  Reviewed the inspection findings.  ',preparedBy:31,versionNo:99,approvedOn:'2026-01-01T00:00:00'})));
    assert.equal(record.summary,'Reviewed the inspection findings.');assert.equal(record.preparedBy,3001);assert.equal(record.preparedByName,'Asha Rao');assert.equal(record.versionNo,1);assert.equal(record.isFinal,'N');assert.equal(record.approvedBy,null);assert.equal(record.approvedOn,null);
    assert.ok(Math.abs(Date.now()-Date.parse(record.preparedOn+'Z'))<10000);assert.match(record.version,/^\d+$/);
    assert.equal((await page()).canFinalize,false);assert.equal((await page(f.member)).minutes,null);
    assert.equal((await f.member.request('MeetingMinutes/'+record.meetingMinutesId)).status,404);
    const event=(await history()).items[0];assert.equal(event.actionType,'MinutesDraftCreated');
    const snapshot=f.ok(await f.owner.request('MeetingMinutes/history/'+event.auditId));assert.equal(snapshot.before,null);assert.equal(snapshot.after.summary,record.summary);
  });
  test('minutes: validation, forged approval and missing concurrency tokens cannot write',async()=>{
    for(const changes of [{summary:' ',discussion:null,decision:null,conclusion:null},{summary:'x'.repeat(20001)},{discussion:'x'.repeat(20001)},{decision:'x'.repeat(20001)},{conclusion:'x'.repeat(20001)},{approvedBy:31},{isFinal:'Y'},{isFinal:'X'}])
      assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body(changes),version:record.version},'PUT')).status,400,JSON.stringify(changes).slice(0,80));
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,f.body(),'PUT')).status,400);
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId+'/finalize',{})).status,400);
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body(),version:record.version},'PUT',{csrf:false})).status,403);
    assert.equal((await get()).version,record.version);assert.equal((await history()).items.length,1);
  });
  test('minutes: hosts read only published records, and outsiders cannot inspect drafts or revision history',async()=>{
    for(const path of ['MeetingMinutes/'+record.meetingMinutesId,'MeetingMinutes/occurrence/'+f.initial.meetingOccurrenceId,'MeetingMinutes/occurrence/'+f.initial.meetingOccurrenceId+'/history']){
      assert.equal((await f.outsider.request(path)).status,404,path);assert.equal((await authClient().request(path)).status,401,path);
    }
    const event=(await history()).items[0];assert.equal((await f.member.request('MeetingMinutes/history/'+event.auditId)).status,403);assert.equal((await f.outsider.request('MeetingMinutes/history/'+event.auditId)).status,404);
    assert.deepEqual(f.ok(await f.outsider.request('MeetingMinutes')),[]);
    for(const [path,body,method] of [['MeetingMinutes',f.body(),'POST'],['MeetingMinutes/'+record.meetingMinutesId,{...f.body(),version:record.version},'PUT'],['MeetingMinutes/'+record.meetingMinutesId+'/finalize',{version:record.version},'POST'],['MeetingMinutes/'+record.meetingMinutesId,undefined,'DELETE']]){
      assert.equal((await f.member.request(path,body,method)).status,403);assert.equal((await f.outsider.request(path,body,method)).status,404);
    }
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body({meetingOccurrenceId:999999}),version:record.version},'PUT')).status,400);
    assert.equal((await request('MeetingMinutes/occurrence/999999')).status,404);
  });
  test('minutes: duplicate draft creation and conflicting saves preserve the winning revision',async()=>{
    const meeting=await f.meeting();const creates=await Promise.all([1,2].map(()=>f.owner.request('MeetingMinutes',f.body({meetingOccurrenceId:meeting.meetingOccurrenceId}))));assert.deepEqual(creates.map(r=>r.status).sort(),[200,409]);
    const writes=await Promise.all(['First update','Second update'].map(summary=>f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body({summary}),version:record.version},'PUT')));
    assert.deepEqual(writes.map(r=>r.status).sort(),[200,409]);const before=record;record=await get();assert.equal(record.createdOn,before.createdOn);assert.equal(record.versionNo,2);assert.notEqual(record.version,before.version);
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,undefined,'DELETE')).status,409);assert.equal((await history()).items.length,2);
  });
  test('minutes: approval requires meeting completion and a saved summary and decisions',async()=>{
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId+'/finalize',{version:record.version})).status,409);
    f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:f.initial.meetingOccurrenceId}));
    record=f.ok(await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body({decision:' '}),version:record.version},'PUT'));
    assert.equal((await page()).canFinalize,false);assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId+'/finalize',{version:record.version})).status,400);
    record=f.ok(await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body({decision:'No decisions were made.'}),version:record.version},'PUT'));
    assert.equal((await page()).canFinalize,true);
    const saves=await Promise.all([f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body({summary:'Concurrent final draft'}),version:record.version},'PUT'),request('MeetingMinutes/'+record.meetingMinutesId+'/finalize',{version:record.version})]);
    assert.deepEqual(saves.map(r=>r.status).sort(),[200,409]);record=await get();
    if(record.isFinal!=='Y')record=f.ok(await request('MeetingMinutes/'+record.meetingMinutesId+'/finalize',{version:record.version}));
    assert.equal(record.approvedBy,31);assert.equal(record.isFinal,'Y');assert.ok(record.approvedOn);originalFinal=record;
    const shared=await page(f.member);assert.equal(shared.minutes.summary,record.summary);assert.equal(shared.canEdit,false);assert.equal(shared.canManage,false);
    f.ok(await f.member.request('MeetingMinutes/'+record.meetingMinutesId));assert.equal((await page()).canEdit,false);
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body(),version:record.version},'PUT')).status,409);
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId+'/finalize',{version:record.version})).status,409);
  });
  test('minutes: only an administrator can reopen with a reason, retaining the approved snapshot',async()=>{
    assert.equal((await f.owner.request('MeetingMinutes/'+record.meetingMinutesId+'/reopen',{version:record.version,reason:'Correction'})).status,403);
    assert.equal((await request('MeetingMinutes/'+record.meetingMinutesId+'/reopen',{version:record.version,reason:' '})).status,400);
    assert.equal((await request('MeetingMinutes/'+record.meetingMinutesId+'/reopen',{version:'1',reason:'Correction'})).status,409);
    record=f.ok(await request('MeetingMinutes/'+record.meetingMinutesId+'/reopen',{version:record.version,reason:'  Correct an omitted decision  '}));
    assert.equal(record.isFinal,'N');assert.equal(record.approvedBy,null);assert.equal(record.approvedOn,null);assert.equal(record.meetingMinutesId,originalFinal.meetingMinutesId);assert.equal(record.preparedBy,originalFinal.preparedBy);
    assert.equal((await page(f.member)).minutes,null);assert.equal((await f.member.request('MeetingMinutes/'+record.meetingMinutesId)).status,404);
    const event=(await history()).items[0];assert.equal(event.remarks,'Correct an omitted decision');const revision=f.ok(await f.owner.request('MeetingMinutes/history/'+event.auditId));
    assert.equal(revision.before.isFinal,'Y');assert.equal(revision.before.summary,originalFinal.summary);assert.equal(revision.before.approvedBy,31);assert.equal(revision.after.isFinal,'N');
    assert.equal((await request('MeetingMinutes/'+record.meetingMinutesId+'/reopen',{version:record.version,reason:'Again'})).status,409);
  });
  test('minutes: history pagination retains every revision and removed memberships lose published access',async()=>{
    for(let i=0;i<21;i++)record=f.ok(await f.owner.request('MeetingMinutes/'+record.meetingMinutesId,{...f.body({summary:'Revision check '+i}),version:record.version},'PUT'));
    const first=await history();assert.equal(first.items.length,20);assert.ok(first.nextBeforeId);
    const second=f.ok(await f.owner.request('MeetingMinutes/occurrence/'+f.initial.meetingOccurrenceId+'/history?beforeId='+first.nextBeforeId));
    assert.ok(second.items.length>0);assert.equal(second.nextBeforeId,null);assert.ok(second.items.every(e=>e.auditId<first.nextBeforeId));
    const dbCount=Number(sql(`SELECT count(*) FROM "MeetingAuditLog" WHERE "EntityName"='MeetingMinutes' AND "MeetingOccurrenceId"=${f.initial.meetingOccurrenceId}`));assert.equal(first.items.length+second.items.length,dbCount);
    record=f.ok(await f.owner.request('MeetingMinutes/'+record.meetingMinutesId+'/finalize',{version:record.version}));assert.equal(record.approvedBy,3001,'The owner may approve their own draft in this local workflow');
    // Everyone on the meeting except the approver is told the minutes are approved (and an email is queued).
    assert.equal(sql(`SELECT string_agg(w."EmployeeId"||':'||(e."Id" IS NOT NULL),',' ORDER BY w."EmployeeId") FROM "WorkNotice" w LEFT JOIN "MeetingEmailDelivery" e ON e."WorkNoticeId"=w."Id" WHERE w."Kind"='MinutesApproved' AND w."MeetingOccurrenceId"=${f.initial.meetingOccurrenceId} AND w."CreatedBy"=3001`),'3002:true');
    f.ok(await f.owner.request('MeetingParticipant/'+f.initial.assignment.meetingParticipantId,undefined,'DELETE'));
    assert.equal((await f.member.request('MeetingMinutes/'+record.meetingMinutesId)).status,404);assert.equal((await f.member.request('MeetingMinutes/occurrence/'+f.initial.meetingOccurrenceId)).status,404);
  });
  test('minutes: scheduled, cancelled, closed and inconsistent timestamps reject draft changes',async()=>{
    for(const [status,start,end] of [[82,'NULL','NULL'],[85,"now() AT TIME ZONE 'UTC'",'NULL'],[86,"(now() AT TIME ZONE 'UTC') - interval '1 minute'","now() AT TIME ZONE 'UTC'"],[83,"(now() AT TIME ZONE 'UTC') + interval '1 hour'",'NULL'],[84,"now() AT TIME ZONE 'UTC'",'NULL'],[84,"now() AT TIME ZONE 'UTC'","(now() AT TIME ZONE 'UTC') - interval '1 minute'"]]){
      const m=await f.meeting(false);sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=${status},"ActualStartDateTime"=${start},"ActualEndDateTime"=${end} WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);
      assert.equal((await page(f.owner,m.meetingOccurrenceId)).canEdit,false);assert.equal((await f.owner.request('MeetingMinutes',f.body({meetingOccurrenceId:m.meetingOccurrenceId}))).status,409);
    }
  });
}
