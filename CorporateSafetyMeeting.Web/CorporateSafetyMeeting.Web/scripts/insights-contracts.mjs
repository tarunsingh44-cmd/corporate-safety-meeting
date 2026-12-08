import assert from 'node:assert/strict';
import {test} from 'node:test';
import {meetingReportFixture} from './meeting-report-fixture.mjs';
export function registerInsightsTests(context){
  const {request,sql}=context;let f;const path='MeetingInsights?from=2027-12-01&to=2027-12-31';
  test('insights: aggregates managed meetings without leaking other organizers or attendee data',async()=>{
    f=await meetingReportFixture(context,8800);f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:f.id}));
    sql(`UPDATE "MeetingSeries" SET "Department"='Safety' WHERE "MeetingSeriesId"=(SELECT "MeetingSeriesId" FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId"=${f.id});
      INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId","EmployeeId","AttendanceStatusId","DurationMinutes") VALUES(${f.id},8802,111,5),(${f.id},8802,112,0);`);
    const data=f.ok(await f.owner.request(path));assert.equal(data.totalMeetings,1);assert.equal(data.overdueCount,1);assert.equal(data.pendingCount,1);assert.equal(data.pending[0].ready,true);
    assert.deepEqual(data.attendance,[{month:'2027-12',completedMeetings:1,assigned:1,recorded:1,notRecorded:0,coveragePercent:100}]);
    assert.equal(data.overdue[0].owner,'Report attendee');assert.deepEqual(data.departments,['Safety']);
    const other=f.ok(await f.outsider.request(path));assert.equal(other.totalMeetings,0);assert.equal(other.overdueCount,0);assert.equal(other.pendingCount,0);assert.deepEqual(other.departments,[]);
    assert.equal((await f.member.request(path)).status,403);assert.equal((await context.authClient().request(path)).status,401);
  });
  test('insights: date, series department and type filters apply to all summaries and queues',async()=>{
    assert.equal(f.ok(await f.owner.request(path+'&department=Safety&meetingTypeId=21')).totalMeetings,1);
    for(const suffix of ['&department=Unknown','&meetingTypeId=22']){
      const data=f.ok(await f.owner.request(path+suffix));assert.equal(data.totalMeetings,0);assert.equal(data.overdueCount,0);assert.equal(data.pendingCount,0);
    }
    assert.equal(f.ok(await f.owner.request('MeetingInsights?from=2028-01-01&to=2028-01-31')).totalMeetings,0);
    for(const query of ['from=2027-12-31&to=2027-12-01','from=2020-01-01&to=2027-01-01','from=bad','meetingTypeId=0'])
      assert.equal((await f.owner.request('MeetingInsights?'+query)).status,400);
  });
  test('insights: completed actions and finalized minutes leave the queues and absent evidence stays distinct',async()=>{
    sql(`UPDATE "MeetingActionItem" SET "ClosedBy"=8801,"ClosedOn"=now() AT TIME ZONE 'UTC' WHERE "MeetingOccurrenceId"=${f.id};
      DELETE FROM "MeetingAttendance" WHERE "MeetingOccurrenceId"=${f.id};`);
    f.ok(await f.owner.request('MeetingMinutes/'+f.minutes.meetingMinutesId+'/finalize',{version:f.minutes.version}));
    const data=f.ok(await f.owner.request(path));assert.equal(data.overdueCount,0);assert.equal(data.pendingCount,0);
    assert.equal(data.attendance[0].notRecorded,1);assert.equal(data.attendance[0].coveragePercent,0);
    assert.ok(f.ok(await request(path)).totalMeetings>=1);
  });
}
