import assert from 'node:assert/strict';
import {test} from 'node:test';
import {attendanceCorrectionsFixture} from './attendance-corrections-fixture.mjs';

export function registerAttendanceCorrectionTests(context) {
  const {request,sql,authClient}=context;
  let f;
  const path=(employee=8102)=>`AttendanceCorrections/${f.id}/${employee}`;
  const page=async(client=f.owner)=>f.ok(await client.request('MeetingAttendance/review/'+f.id));
  const person=async(employee=8102)=> (await page()).people.find(p=>p.employeeId===employee);
  const body=(p,overrides={})=>({version:p.correction?.version??null,sourceToken:p.sourceToken,reason:'Checked the room visits with the attendee.',confirmed:true,attendanceStatusId:111,durationMinutes:4,...overrides});
  const save=(p,overrides={},client=f.owner)=>client.request(path(p.employeeId),body(p,overrides),'PUT');
  const history=(employee=8102,client=f.owner,before)=>client.request(path(employee)+'/history'+(before?'?beforeId='+before:''));
  const evidence=()=>sql(`SELECT jsonb_build_object('records',(SELECT jsonb_agg(a ORDER BY "MeetingAttendanceId") FROM "MeetingAttendance" a WHERE "MeetingOccurrenceId"=${f.id}),'visits',(SELECT jsonb_agg(v ORDER BY "Id") FROM "MeetingAttendanceInterval" v WHERE "MeetingAttendanceId"=${f.room}))`);
  test('attendance corrections: preserve original evidence and approve an outcome with an authenticated actor',async()=>{
    f=await attendanceCorrectionsFixture(context);
    const before=evidence(),p=await person(),review=await page();
    assert.equal(review.canCorrect,true);assert.equal(review.maxDurationMinutes,60);assert.equal(review.reviewedCount,0);
    assert.deepEqual(review.correctionStatuses.map(s=>s.statusName),['Present','Late','Absent','Excused']);
    const saved=f.ok(await save(p,{reason:'  Confirmed four minutes across two visits.  ',changedBy:31}));
    assert.equal(saved.state,'Approved');assert.equal(saved.changedByName,'Asha Rao');assert.equal(saved.revision,1);assert.equal(saved.sourceChanged,false);
    assert.equal(saved.reason,'Confirmed four minutes across two visits.');assert.equal(evidence(),before);
    assert.ok(Math.abs(Date.now()-Date.parse(saved.changedOn))<15000);
    assert.equal((await page()).reviewedCount,1);assert.equal((await person()).records[0].visits.length,2);
    assert.equal(f.ok(await history()).items[0].reason,saved.reason);
    assert.doesNotMatch(JSON.stringify(await page()),/Private source note|"sourceJson"|"evidence"|sessionId|password|remarks/i);
  });
  test('attendance corrections: owner/admin can write, hosts can review all, attendees can only read themselves',async()=>{
    const p=await person();
    assert.equal((await page(f.member)).canReviewAll,true);assert.equal((await page(f.member)).canCorrect,false);
    assert.equal((await page(f.member)).people[0].sourceToken,null);
    assert.equal((await save(p,{},f.member)).status,403);
    assert.equal((await save(p,{},f.outsider)).status,403);
    assert.equal((await authClient().request(path(),body(p),'PUT')).status,401);
    assert.equal((await f.owner.request(path(),body(p),'PUT',{csrf:false})).status,403);
    assert.equal((await history(8102,f.outsider)).status,404);
    assert.deepEqual((await page(f.outsider)).people.map(p=>p.employeeId),[8103]);
    f.ok(await request(path(),body(p,{reason:'Administrator checked the same source.'}),'PUT'));
    assert.equal((await person()).correction.revision,2);
  });
  test('attendance corrections: validate evidence confirmation, status, reasons and duration against actual meeting length',async()=>{
    const p=await person();
    for(const patch of [{confirmed:false},{reason:' '},{reason:'x'.repeat(501)},{sourceToken:'invalid'},{attendanceStatusId:113},{attendanceStatusId:999999},
      {attendanceStatusId:null},{durationMinutes:-1},{durationMinutes:61},{durationMinutes:1.5},{attendanceStatusId:112,durationMinutes:0}]) {
      assert.equal((await save(p,patch)).status,400,JSON.stringify(patch));
    }
    assert.equal((await save(p,{sourceToken:'0'.repeat(64)})).status,409);
    assert.equal((await save(p,{version:null})).status,409);
    assert.equal((await f.owner.request(path(999999),body(p),'PUT')).status,404);
    assert.equal((await person()).correction.revision,2);
  });
  test('attendance corrections: concurrent creates and updates serialize with one winning version',async()=>{
    let p=await person(8103);
    const create=await Promise.all([save(p,{attendanceStatusId:112,durationMinutes:null}),save(p,{attendanceStatusId:115,durationMinutes:null})]);
    assert.deepEqual(create.map(r=>r.status).sort(),[200,409]);
    p=await person(8103);assert.equal(p.records.length,0,'No raw attendance is manufactured');
    const update=await Promise.all([save(p,{attendanceStatusId:111,durationMinutes:null}),save(p,{attendanceStatusId:114,durationMinutes:0})]);
    assert.deepEqual(update.map(r=>r.status).sort(),[200,409]);
    assert.equal((await person(8103)).correction.revision,2);assert.equal(f.ok(await history(8103)).items.length,2);
  });
  test('attendance corrections: source changes invalidate approval and reject stale submissions until reviewed again',async()=>{
    let p=await person();const before=evidence();
    sql(`UPDATE "MeetingAttendance" SET "DurationMinutes"=5 WHERE "MeetingAttendanceId"=${f.room}`);
    assert.equal((await save(p)).status,409);p=await person();assert.equal(p.correction.sourceChanged,true);assert.equal((await page()).reviewedCount,1);
    const changed=evidence();assert.notEqual(changed,before);
    f.ok(await save(p));assert.equal((await person()).correction.sourceChanged,false);assert.equal(evidence(),changed);
    sql(`UPDATE "MeetingAttendanceInterval" SET "LastSeenOn"="LastSeenOn" + interval '1 second' WHERE "MeetingAttendanceId"=${f.room}`);
    assert.equal((await person()).correction.sourceChanged,true);
    f.ok(await save(await person()));
  });
  test('attendance corrections: withdraw and reapprove retain complete history including missing and duplicate evidence',async()=>{
    let p=await person(8103);
    const withdrawn=f.ok(await f.owner.request(path(8103)+'/withdraw',body(p,{reason:'Additional evidence needs review.'})));
    assert.equal(withdrawn.state,'Withdrawn');assert.equal((await page()).reviewedCount,1);
    p=await person(8103);assert.equal((await f.owner.request(path(8103)+'/withdraw',body(p))).status,409);
    f.ok(await save(p,{attendanceStatusId:115,durationMinutes:null}));
    assert.deepEqual(f.ok(await history(8103)).items.map(x=>x.state),['Approved','Withdrawn','Approved','Approved']);
    sql(`INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId","EmployeeId","AttendanceStatusId") VALUES (${f.id},8103,112),(${f.id},8103,115)`);
    p=await person(8103);assert.equal(p.needsReview,true);assert.equal(p.correction.sourceChanged,true);assert.equal(p.records.length,2);
    f.ok(await save(p,{attendanceStatusId:115,durationMinutes:null}));
    p=await person(8103);assert.equal(p.needsReview,true);assert.equal(p.records.length,2);assert.equal(p.correction.sourceChanged,false);
  });
  test('attendance corrections: lifecycle, actual clock and open-visit guards prevent invalid review',async()=>{
    const before=await person();
    for(const status of [81,82,83,85,86]){
      sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=${status} WHERE "MeetingOccurrenceId"=${f.id}`);
      assert.equal((await page()).canCorrect,false);assert.equal((await save(before)).status,409);
    }
    sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=84,"ActualEndDateTime"='2026-11-01T08:00:00' WHERE "MeetingOccurrenceId"=${f.id}`);
    assert.equal((await save(before)).status,409);
    sql(`UPDATE "MeetingOccurrence" SET "ActualEndDateTime"='2026-11-01T10:00:00' WHERE "MeetingOccurrenceId"=${f.id};
      UPDATE "MeetingAttendanceInterval" SET "LeftOn"=NULL WHERE "Id"=(SELECT max("Id") FROM "MeetingAttendanceInterval" WHERE "MeetingAttendanceId"=${f.room})`);
    assert.equal((await page()).canCorrect,false);assert.equal((await save(before)).status,409);
    sql(`UPDATE "MeetingAttendanceInterval" SET "LeftOn"='2026-11-01T09:10:00' WHERE "MeetingAttendanceId"=${f.room} AND "LeftOn" IS NULL`);
    f.ok(await save(await person()));
  });
  test('attendance corrections: historical removed/inactive people stay visible to reviewers without granting them access',async()=>{
    const p=await person(8103);
    sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${f.id} AND "EmployeeId"=8103; UPDATE "Employees" SET "IsDeleted"='Y' WHERE "EmployeeId"=8103;`);
    assert.equal((await person(8103)).assignment,'Removed');assert.equal((await person(8103)).employeeActive,false);
    f.ok(await save(p,{attendanceStatusId:115,durationMinutes:null}));
    assert.ok([401,404].includes((await history(8103,f.outsider)).status));
    sql(`UPDATE "Employees" SET "IsDeleted"='N' WHERE "EmployeeId"=8103; UPDATE "MeetingParticipant" SET "IsDeleted"='N' WHERE "MeetingOccurrenceId"=${f.id} AND "EmployeeId"=8103;`);
  });
  test('attendance corrections: audit failure rolls back the outcome and its version',async()=>{
    const p=await person();
    sql(`CREATE FUNCTION fail_attendance_review() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."EntityName"='MeetingAttendanceCorrection' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER attendance_review_failure BEFORE INSERT ON "MeetingAuditLog" FOR EACH ROW EXECUTE FUNCTION fail_attendance_review();`);
    try{assert.equal((await save(p)).status,500);assert.deepEqual((await person()).correction,p.correction);}
    finally{sql('DROP TRIGGER attendance_review_failure ON "MeetingAuditLog"; DROP FUNCTION fail_attendance_review();');}
  });
  test('attendance corrections: history pagination and own-history access retain revisions without exposing private evidence',async()=>{
    for(let i=0;i<21;i++)f.ok(await save(await person(),{reason:'Pagination review '+i}));
    const first=f.ok(await history());assert.equal(first.items.length,20);assert.ok(first.nextBeforeId);
    const second=f.ok(await history(8102,f.owner,first.nextBeforeId));assert.ok(second.items.length);assert.equal(second.nextBeforeId,null);
    assert.ok(second.items.every(x=>x.id<first.nextBeforeId));
    sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=92 WHERE "MeetingParticipantId"=${f.initial.assignment.meetingParticipantId}`);
    assert.equal(f.ok(await history(8102,f.member)).items.length,20);assert.equal((await history(8103,f.member)).status,404);
    assert.doesNotMatch(JSON.stringify(first),/SourceToken|SourceJson|Private source note|sessionId|Remarks/i);
  });
}
