import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isolatedFetch} from './auth-client.mjs';
import {attendanceReportFixture} from './attendance-report-fixture.mjs';

export function parseAttendanceCsv(text){
  text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],value='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
    else if(!quoted&&c===','){row.push(value);value='';}
    else if(!quoted&&c==='\r'&&text[i+1]==='\n'){row.push(value);rows.push(row);row=[];value='';i++;}
    else value+=c;
  }
  assert.equal(quoted,false);assert.equal(value,'');assert.equal(row.length,0);
  const [headers,...data]=rows;assert.ok(headers?.length);
  return {headers,rows:data.map(r=>{assert.equal(r.length,headers.length);return Object.fromEntries(headers.map((h,i)=>[h,r[i]]));})};
}
export function registerAttendanceReportTests(context){
  const {request,sql,authClient,apiUrl}=context;let f;
  const path=()=>`AttendanceReports/${f.id}`;
  const report=async(c=f.owner)=>f.ok(await c.request(path()));
  const csv=async(kind,c=f.owner,extra='')=>{
    const r=await isolatedFetch(`${apiUrl()}/api/${path()}/${kind}.csv${extra}`,{headers:c.headers()});const bytes=Buffer.from(await r.arrayBuffer());
    return {status:r.status,headers:r.headers,bytes,text:bytes.toString('utf8')};
  };
  const snapshot=()=>sql(`SELECT jsonb_build_object('attendance',(SELECT jsonb_agg(a ORDER BY "MeetingAttendanceId") FROM "MeetingAttendance" a WHERE "MeetingOccurrenceId"=${f.id}),
    'intervals',(SELECT jsonb_agg(v ORDER BY "Id") FROM "MeetingAttendanceInterval" v WHERE "MeetingAttendanceId"=${f.room}),
    'reviews',(SELECT jsonb_agg(c ORDER BY "Id") FROM "MeetingAttendanceCorrection" c WHERE "MeetingOccurrenceId"=${f.id}),
    'audit',(SELECT count(*) FROM "MeetingAuditLog" WHERE "MeetingOccurrenceId"=${f.id}))`);
  test('attendance reports: keep record and reviewed-person totals separate without changing evidence',async()=>{
    f=await attendanceReportFixture(context);const before=snapshot();const p=await report();
    assert.equal(p.canReviewAll,true);assert.equal(p.provisional,false);assert.equal(p.people.length,5);
    assert.deepEqual(p.totals,{people:5,assigned:4,recordedPeople:3,notRecordedPeople:2,originalRecords:4,roomVisits:2,openVisits:0,duplicatePeople:1,reviewedPeople:2,unreviewedPeople:3,withdrawnPeople:0,changedEvidencePeople:0});
    assert.deepEqual(p.originalStatuses,[{statusName:'Absent',count:1},{statusName:'Late',count:1},{statusName:'Present',count:2}]);
    assert.deepEqual(p.reviewedStatuses,[{statusName:'Excused',count:1},{statusName:'Present',count:1}]);
    const duplicate=p.people.find(x=>x.employeeId===8605);assert.equal(duplicate.originalDurationMinutes,null);assert.equal(duplicate.duplicateRecords,true);
    assert.equal(p.people.find(x=>x.employeeId===8604).reviewState,'Not reviewed');assert.equal(p.people.find(x=>x.employeeId===8606).assignment,'Removed');
    assert.doesNotMatch(JSON.stringify(p),/sourceToken|sourceJson|"version"|private legacy note|private source note|sessionId|connectionId|"remarks"/i);
    assert.equal(snapshot(),before);
  });
  test('attendance reports: CSV headings, metadata, separate outcomes, repeated visits and unknown durations are precise',async()=>{
    const before=snapshot();const people=await csv('people');assert.equal(people.status,200);
    assert.match(people.headers.get('content-type'),/text\/csv; charset=utf-8/);assert.match(people.headers.get('content-disposition'),/attachment; filename=attendance-\d+-meeting-people-\d{8}-\d{6}\.csv/);
    assert.match(people.headers.get('cache-control'),/no-store/);assert.equal(people.headers.get('x-content-type-options'),'nosniff');assert.equal(people.bytes.subarray(0,3).toString('hex'),'efbbbf');
    const rows=parseAttendanceCsv(people.text).rows;assert.equal(rows.length,5);
    const host=rows.find(r=>r['Employee ID']==='8602');assert.equal(host['Original minutes (single record only)'],'4');assert.equal(host['Room visit count'],'2');assert.equal(host['Last reviewed status'],'Present');assert.equal(host['Review usable'],'Yes');
    assert.equal(rows.find(r=>r['Employee ID']==='8604')['Original statuses'],'');assert.equal(rows.find(r=>r['Employee ID']==='8605')['Original minutes (single record only)'],'');
    assert.ok(rows.every(r=>r.Scope==='Meeting'&&r['Snapshot UTC'].endsWith('Z')&&r['Meeting occurrence ID']===String(f.id)));
    const records=parseAttendanceCsv((await csv('records')).text).rows;assert.equal(records.length,4);assert.equal(records.filter(r=>r['Employee ID']==='8605').length,2);
    assert.equal(records.find(r=>r['Employee ID']==='8606')['Original minutes'],'');assert.doesNotMatch(records.find(r=>r['Employee ID']==='8602')['Join time (stored clock)'],/Z$/);
    const visits=parseAttendanceCsv((await csv('visits')).text).rows;assert.equal(visits.length,2);assert.deepEqual(visits.map(r=>r['Recorded seconds']),['120','120']);assert.ok(visits.every(r=>r['Joined UTC'].endsWith('Z')));
    assert.equal(snapshot(),before);
  });
  test('attendance reports: permission scope applies equally to previews and all exports',async()=>{
    assert.equal(f.ok(await request(path())).people.length,5);assert.equal((await report(f.member)).people.length,5);
    assert.equal(parseAttendanceCsv((await csv('people',f.member)).text).rows.length,5);
    const own=await report(f.outsider);assert.equal(own.canReviewAll,false);assert.deepEqual(own.people.map(p=>p.employeeId),[8603]);
    for(const kind of ['people','records','visits']){
      const file=await csv(kind,f.outsider,'?employeeId=8602&canReviewAll=true');assert.equal(file.status,200);assert.match(file.headers.get('content-disposition'),/-personal-/);
      const rows=parseAttendanceCsv(file.text).rows;assert.equal(rows.length,kind==='people'?1:0);assert.ok(rows.every(r=>r['Employee ID']==='8603'&&r.Scope==='Personal'));
      assert.doesNotMatch(file.text,/Mira Patel|Daniel Thomas|Private legacy note|sourceToken/);
    }
    assert.equal((await authClient().request(path())).status,401);assert.equal((await csv('people',authClient())).status,401);
    assert.equal((await f.owner.request('AttendanceReports/99999999')).status,404);assert.equal((await csv('unknown')).status,404);
  });
  test('attendance reports: withdrawals and changed evidence remain visible but are excluded from reviewed totals',async()=>{
    sql(`UPDATE "MeetingAttendance" SET "DurationMinutes"=5 WHERE "MeetingAttendanceId"=${f.room}`);
    let p=await report();assert.equal(p.totals.changedEvidencePeople,1);assert.equal(p.totals.reviewedPeople,1);assert.equal(p.people.find(p=>p.employeeId===8602).reviewState,'Evidence changed');
    let exported=parseAttendanceCsv((await csv('people')).text).rows.find(r=>r['Employee ID']==='8602');assert.equal(exported['Review usable'],'No');assert.equal(exported['Last reviewed status'],'Present');
    const review=f.ok(await f.owner.request('MeetingAttendance/review/'+f.id)).people.find(p=>p.employeeId===8603);
    f.ok(await f.owner.request(`AttendanceCorrections/${f.id}/8603/withdraw`,{version:review.correction.version,sourceToken:review.sourceToken,reason:'Rechecking the excused absence.',confirmed:true}));
    p=await report();assert.equal(p.totals.withdrawnPeople,1);assert.equal(p.totals.reviewedPeople,0);assert.deepEqual(p.reviewedStatuses,[]);
    assert.equal(parseAttendanceCsv((await csv('people')).text).rows.find(r=>r['Employee ID']==='8603')['Review state'],'Withdrawn');
  });
  test('attendance reports: every download rereads permissions and source data, including host demotion and removal',async()=>{
    sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=92 WHERE "MeetingParticipantId"=${f.initial.assignment.meetingParticipantId}`);
    assert.equal((await report(f.member)).canReviewAll,false);assert.equal(parseAttendanceCsv((await csv('people',f.member)).text).rows.length,1);
    sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${f.id} AND "EmployeeId"=8603`);
    assert.equal((await f.outsider.request(path())).status,404);assert.equal((await csv('people',f.outsider)).status,404);
    sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=91 WHERE "MeetingParticipantId"=${f.initial.assignment.meetingParticipantId}; UPDATE "MeetingParticipant" SET "IsDeleted"='N' WHERE "MeetingOccurrenceId"=${f.id} AND "EmployeeId"=8603`);
  });
  test('attendance reports: provisional and empty reports preserve headers without inventing rows',async()=>{
    const empty=f.ok(await f.owner.request('MeetingOccurrence',{meetingSeriesId:f.series.meetingSeriesId,meetingCode:'REPORT-EMPTY',occurrenceDate:'2028-01-01',scheduledStartDateTime:'2028-01-01T09:00:00',scheduledEndDateTime:'2028-01-01T10:00:00',meetingStatusId:82}));
    const id=f.id;f.id=empty.meetingOccurrenceId;
    try{const p=await report();assert.equal(p.provisional,true);assert.equal(p.people.length,0);for(const kind of ['people','records','visits'])assert.equal(parseAttendanceCsv((await csv(kind)).text).rows.length,0);}finally{f.id=id;}
    sql(`UPDATE "MeetingAttendanceInterval" SET "LeftOn"=NULL WHERE "Id"=(SELECT max("Id") FROM "MeetingAttendanceInterval" WHERE "MeetingAttendanceId"=${f.room})`);
    assert.equal((await report()).provisional,true);assert.equal((await report()).totals.openVisits,1);
    const open=parseAttendanceCsv((await csv('visits')).text).rows.find(r=>r['Visit state']==='Open');assert.equal(open['Left UTC'],'');assert.equal(open['Recorded seconds'],'110');
    sql(`UPDATE "MeetingAttendanceInterval" SET "LeftOn"='2026-11-01T09:10:00' WHERE "MeetingAttendanceId"=${f.room} AND "LeftOn" IS NULL; UPDATE "MeetingOccurrence" SET "MeetingStatusId"=86 WHERE "MeetingOccurrenceId"=${f.id}`);
    assert.equal((await report()).provisional,false);assert.equal((await csv('people')).status,200);
    sql(`UPDATE "MeetingOccurrence" SET "MeetingStatusId"=84 WHERE "MeetingOccurrenceId"=${f.id}`);
  });
  test('attendance reports: CSV quoting, Unicode and dangerous spreadsheet text are handled without column injection',async()=>{
    // psql normalizes CRLF in SQL source; encode fixture values to preserve the exact stored text.
    const q=s=>`convert_from(decode('${Buffer.from(s).toString('base64')}','base64'),'UTF8')`;
    const name='Zoë, "शर्मा"\nTraining';sql(`UPDATE "Employees" SET "EmployeeName"=${q(name)} WHERE "EmployeeId"=8604`);
    let rows=parseAttendanceCsv((await csv('people')).text).rows;assert.equal(rows.find(r=>r['Employee ID']==='8604')['Employee name'],name);
    for(const input of ['=1+2','+1','-1','@SUM(A1)',' \t=2','\tordinary','\r=4','\n=5','\uFEFF=6','＝1','＋2','－3','＠SUM(A1)','=1,"\r\n=2']){
      sql(`UPDATE "Employees" SET "EmployeeName"=${q(input)} WHERE "EmployeeId"=8604`);
      rows=parseAttendanceCsv((await csv('people')).text).rows;assert.equal(rows.length,5);assert.equal(rows.find(r=>r['Employee ID']==='8604')['Employee name'],"'"+input);
    }
    sql(`UPDATE "Employees" SET "EmployeeName"='Noah Singh' WHERE "EmployeeId"=8604; UPDATE "MeetingSeries" SET "Title"='=2+3' WHERE "MeetingSeriesId"=${f.series.meetingSeriesId};
      UPDATE "MeetingAttendanceCorrection" SET "Reason"='=3+4' WHERE "MeetingOccurrenceId"=${f.id} AND "EmployeeId"=8602`);
    rows=parseAttendanceCsv((await csv('people')).text).rows;assert.ok(rows.every(r=>r['Meeting title']==="'=2+3"));assert.equal(rows.find(r=>r['Employee ID']==='8602')['Last review reason'],"'=3+4");
    const before=snapshot();await csv('people');await csv('records');await csv('visits');assert.equal(snapshot(),before);
  });
}
