import assert from 'node:assert/strict';import {test} from 'node:test';import {actionsFixture} from './actions-fixture.mjs';import {registerMyWorkTests} from './my-work-contracts.mjs';
export function registerActionTests(context) {
  let f;const get=async(id,c=f.owner)=>f.ok(await c.request('MeetingActionItem/'+id));
  test('actions: create uses existing masters, active membership and trusted actor with audited UTC timestamps',async()=>{
    f=await actionsFixture(context);const v=await f.create({actionDescription:'  Arrange briefing  ',createdBy:4004});const a=v.item;
    assert.equal(a.statusName,'Open');assert.equal(a.actionDescription,'Arrange briefing');assert.equal(a.createdBy,4001);assert.equal(a.assignedToName,'Mira Patel');assert.equal(a.closedOn,null);assert.ok(Math.abs(Date.parse(a.createdOn+'Z')-Date.now())<10000);assert.ok(v.canEdit);assert.deepEqual(v.allowedActions,['start','complete','cancel']);
    const p=f.ok(await f.owner.request('MeetingActionItem/occurrence/'+a.meetingOccurrenceId));assert.deepEqual(p.owners.map(x=>x.employeeId).sort(),[4002,4003,4005]);assert.equal(p.priorities.length,2);assert.equal(p.agenda.length,1);
    const h=f.ok(await f.owner.request('MeetingActionItem/'+a.meetingActionItemId+'/history'));assert.equal(h.items[0].after.createdBy,4001);assert.equal(h.items[0].before,null);
    const r=await f.member.request('MeetingActionItem/'+a.meetingActionItemId);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(r.body.data.canEdit,false);assert.deepEqual(r.body.data.allowedActions,['start','complete']);
  });
  test('actions: validate mandatory owner/date/priority/text and prevent status injection and foreign agenda links',async()=>{
    const other=await f.meeting();
    for(const changes of [{actionDescription:' '},{actionDescription:'x'.repeat(5001)},{assignedToEmployeeId:null},{assignedToEmployeeId:4006},{assignedToEmployeeId:4001},{assignedToEmployeeId:999999},{targetDate:null},{targetDate:'2026-02-30'},{priorityId:213},{priorityId:99999},{actionItemStatusId:203},{meetingAgendaId:other.agenda.meetingAgendaId}])
      assert.equal((await f.owner.request('MeetingActionItem',f.body(changes))).status,400,JSON.stringify(changes));
    const item=(await f.create()).item;
    assert.equal((await f.owner.request('MeetingActionItem/'+item.meetingActionItemId,f.body(),'PUT')).status,400);
    assert.equal((await f.owner.request('MeetingActionItem/'+item.meetingActionItemId,{...f.body({meetingOccurrenceId:other.meetingOccurrenceId}),version:item.version},'PUT')).status,400);
    assert.equal((await f.owner.request('MeetingActionItem',f.body(),'POST',{csrf:false})).status,403);
  });
  test('actions: assigned readers cannot create/edit others work and outsiders cannot inspect actions or history',async()=>{
    const a=(await f.create()).item;
    for(const c of [f.member,f.second])assert.equal((await c.request('MeetingActionItem',f.body())).status,403);
    assert.equal((await f.member.request('MeetingActionItem/'+a.meetingActionItemId,{...f.body(),version:a.version},'PUT')).status,403);
    assert.equal((await f.transition(f.second,a,'complete')).status,403);assert.equal((await f.transition(f.member,a,'cancel')).status,403);
    assert.equal((await f.outsider.request('MeetingActionItem/'+a.meetingActionItemId)).status,404);assert.equal((await f.outsider.request('MeetingActionItem/occurrence/'+a.meetingOccurrenceId)).status,404);
    assert.equal((await f.outsider.request('MeetingActionItem/'+a.meetingActionItemId+'/history')).status,404);assert.equal((await f.member.request('MeetingActionItem/'+a.meetingActionItemId+'/history')).status,403);
    const p=f.ok(await f.second.request('MeetingActionItem/occurrence/'+a.meetingOccurrenceId));assert.deepEqual(p.owners,[]);assert.deepEqual(p.priorities,[]);assert.deepEqual(p.items.find(x=>x.item.meetingActionItemId===a.meetingActionItemId).allowedActions,[]);
  });
  test('actions: owner starts and completes once, preserving closure actor, note and before/after history',async()=>{
    let a=(await f.create()).item;
    a=f.ok(await f.transition(f.member,a,'start','')).item;assert.equal(a.statusName,'In Progress');assert.equal(a.closedOn,null);
    assert.equal((await f.transition(f.member,a,'start')).status,409);assert.equal((await f.transition(f.member,a,'complete',' ')).status,400);
    const original=a;a=f.ok(await f.transition(f.member,a,'complete','Briefing delivered to all shift members.')).item;
    assert.equal(a.statusName,'Completed');assert.equal(a.closedBy,4002);assert.ok(Math.abs(Date.parse(a.closedOn+'Z')-Date.now())<10000);
    assert.equal((await f.transition(f.member,original,'complete')).status,409);assert.equal((await f.transition(f.member,a,'reopen')).status,403);
    assert.equal((await f.owner.request('MeetingActionItem/'+a.meetingActionItemId,{...f.body(),version:a.version},'PUT')).status,409);
    const h=f.ok(await f.owner.request('MeetingActionItem/'+a.meetingActionItemId+'/history'));assert.equal(h.items[0].note,'Briefing delivered to all shift members.');assert.equal(h.items[0].before.statusName,'In Progress');assert.equal(h.items[0].after.statusName,'Completed');
  });
  test('actions: managers cancel and reopen with reasons while retaining the original record',async()=>{
    let a=(await f.create()).item;const id=a.meetingActionItemId;
    assert.equal((await f.transition(f.owner,a,'cancel','')).status,400);
    a=f.ok(await f.transition(f.owner,a,'cancel','Covered by an existing action.')).item;assert.equal(a.closedBy,4001);assert.equal(a.statusName,'Cancelled');
    assert.equal((await f.transition(f.owner,a,'complete')).status,409);assert.equal((await f.transition(f.owner,a,'reopen','')).status,400);
    a=f.ok(await f.transition(f.owner,a,'reopen','A new shift also needs this briefing.')).item;assert.equal(a.meetingActionItemId,id);assert.equal(a.closedBy,null);assert.equal(a.closedOn,null);assert.equal(a.statusName,'Open');
    a=f.ok(await f.transition(f.owner,a,'complete','Organizer verified delivery.')).item;assert.equal(a.closedBy,4001);
    a=f.ok(await f.transition({request:context.request},a,'reopen','Correction required by administrator.')).item;assert.equal(a.statusName,'Open');
  });
  test('actions: overdue is a UTC date calculation without rewriting stored workflow status',async()=>{
    const today=new Date().toISOString().slice(0,10), yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
    const a=await f.create({targetDate:yesterday}),b=await f.create({targetDate:today});
    assert.equal(a.isOverdue,true);assert.equal(a.item.statusName,'Open');assert.equal(b.isOverdue,false);
    const done=f.ok(await f.transition(f.member,a.item,'complete'));assert.equal(done.isOverdue,false);
    const p=f.ok(await f.owner.request('MeetingActionItem/occurrence/'+a.item.meetingOccurrenceId));assert.equal(p.asOfDate,today);
  });
  test('actions: stale edits and reassignment-versus-completion races preserve a single winning change',async()=>{
    let a=(await f.create()).item;
    const edits=await Promise.all(['First','Second'].map(actionDescription=>f.owner.request('MeetingActionItem/'+a.meetingActionItemId,{...f.body({actionDescription}),version:a.version},'PUT')));
    assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);a=(await get(a.meetingActionItemId)).item;
    const race=await Promise.all([f.owner.request('MeetingActionItem/'+a.meetingActionItemId,{...f.body({assignedToEmployeeId:4003}),version:a.version},'PUT'),f.transition(f.member,a,'complete')]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
    const final=(await get(a.meetingActionItemId)).item;assert.ok(final.statusName==='Completed'&&final.assignedToEmployeeId===4002||final.statusName==='Open'&&final.assignedToEmployeeId===4003);
  });
  test('actions: removed/archived assignees lose progress access and managers can reassign retained work',async()=>{
    const m=await f.meeting();let a=(await f.create({meetingOccurrenceId:m.meetingOccurrenceId,meetingAgendaId:m.agenda.meetingAgendaId})).item;
    context.sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingParticipantId"=${m.assignments[0].meetingParticipantId}`);
    assert.equal((await f.member.request('MeetingActionItem/'+a.meetingActionItemId)).status,404);
    let v=await get(a.meetingActionItemId);assert.equal(v.ownerEligible,false);assert.deepEqual(v.allowedActions,['cancel']);assert.equal(v.item.assignedToName,'Mira Patel');
    a=f.ok(await f.owner.request('MeetingActionItem/'+a.meetingActionItemId,{...f.body({meetingOccurrenceId:m.meetingOccurrenceId,meetingAgendaId:m.agenda.meetingAgendaId,assignedToEmployeeId:4005}),version:a.version},'PUT')).item;
    context.sql('UPDATE "Employees" SET "IsDeleted"=\'Y\' WHERE "EmployeeId"=4005');
    v=await get(a.meetingActionItemId);assert.equal(v.ownerEligible,false);assert.equal((await f.transition(f.owner,a,'complete')).status,409);
    assert.equal((await f.owner.request('MeetingActionItem/'+a.meetingActionItemId,{...f.body({meetingOccurrenceId:m.meetingOccurrenceId,meetingAgendaId:m.agenda.meetingAgendaId,assignedToEmployeeId:4005}),version:a.version},'PUT')).status,400);
    context.sql('UPDATE "Employees" SET "IsDeleted"=\'N\' WHERE "EmployeeId"=4005');
  });
  test('actions: completed meetings allow follow-up, inactive series retain it, other meeting states reject writes',async()=>{
    const m=await f.meeting();let a=(await f.create({meetingOccurrenceId:m.meetingOccurrenceId,meetingAgendaId:m.agenda.meetingAgendaId})).item;
    f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:m.meetingOccurrenceId}));
    context.sql(`UPDATE "MeetingSeries" SET "IsActive"='N' WHERE "MeetingSeriesId"=${f.series.meetingSeriesId}`);
    a=f.ok(await f.transition(f.member,a,'start')).item;
    context.sql(`UPDATE "MeetingSeries" SET "IsActive"='Y' WHERE "MeetingSeriesId"=${f.series.meetingSeriesId}`);
    for(const status of [81,82,85,86]) {
      context.sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=${status} WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);
      const p=f.ok(await f.owner.request('MeetingActionItem/occurrence/'+m.meetingOccurrenceId));assert.equal(p.canCreate,false);assert.equal(p.items[0].canEdit,false);
      assert.equal((await f.transition(f.member,a,'complete')).status,409);
      assert.equal((await f.owner.request('MeetingActionItem',f.body({meetingOccurrenceId:m.meetingOccurrenceId,meetingAgendaId:null}))).status,409);
    }
    context.sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=84,"ActualEndDateTime"="ActualStartDateTime"-interval '1 hour' WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId}`);
    assert.equal((await f.transition(f.owner,a,'cancel')).status,409);
  });
  test('actions: missing status masters fail atomically and inactive status records remain read-only',async()=>{
    let a=(await f.create()).item;
    context.sql('UPDATE "ActionItemStatusMaster" SET "IsDeleted"=\'Y\' WHERE "ActionItemStatusId"=203');
    assert.equal((await f.transition(f.member,a,'complete')).status,409);assert.equal((await get(a.meetingActionItemId)).item.version,a.version);
    context.sql('UPDATE "ActionItemStatusMaster" SET "IsDeleted"=\'N\' WHERE "ActionItemStatusId"=203');
    context.sql('UPDATE "ActionItemStatusMaster" SET "IsDeleted"=\'Y\' WHERE "ActionItemStatusId"=201');
    assert.equal((await f.owner.request('MeetingActionItem',f.body())).status,409);
    assert.equal((await get(a.meetingActionItemId)).canEdit,false);assert.equal((await f.transition(f.member,a,'start')).status,409);
    context.sql('UPDATE "ActionItemStatusMaster" SET "IsDeleted"=\'N\' WHERE "ActionItemStatusId"=201');
  });
  test('actions: audit pagination retains all edits and nullable legacy columns do not break reads',async()=>{
    let a=(await f.create()).item;
    for(let i=0;i<21;i++)a=f.ok(await f.owner.request('MeetingActionItem/'+a.meetingActionItemId,{...f.body({actionDescription:'Revision '+i}),version:a.version},'PUT')).item;
    const first=f.ok(await f.owner.request('MeetingActionItem/'+a.meetingActionItemId+'/history')),older=f.ok(await f.owner.request('MeetingActionItem/'+a.meetingActionItemId+'/history?beforeId='+first.nextBeforeId));
    assert.equal(first.items.length,20);assert.equal(older.items.length,2);assert.equal(new Set([...first.items,...older.items].map(x=>x.auditId)).size,22);assert.equal(older.nextBeforeId,null);
    context.sql(`UPDATE "MeetingActionItem" SET "CreatedOn"=null,"AssignedToEmployeeId"=null,"TargetDate"=null WHERE "MeetingActionItemId"=${a.meetingActionItemId}`);
    const legacy=await get(a.meetingActionItemId);assert.equal(legacy.item.createdOn,null);assert.equal(legacy.ownerEligible,false);assert.equal(legacy.isOverdue,false);
    assert.equal((await f.owner.request('MeetingActionItem/'+a.meetingActionItemId+'/history?beforeId=0')).status,400);
  });
  registerMyWorkTests(context,()=>f);
}
