import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attendanceReviewFixture } from './attendance-review-fixture.mjs';
import { connectRoom } from './room-client.mjs';

export function registerAttendanceReviewTests(context) {
  const {request,sql,authClient,apiUrl}=context;
  let fixture;
  const path=()=> 'MeetingAttendance/review/'+fixture.id;
  const read=async (client)=>fixture.ok(await (client?.request??request)(path()));
  test('attendance review: roster, saved statuses, visit duration and legacy anomalies are accurate without writes',async()=>{
    fixture=await attendanceReviewFixture(context);
    const before=sql(`SELECT json_agg(a ORDER BY "MeetingAttendanceId") FROM "MeetingAttendance" a WHERE "MeetingOccurrenceId"=${fixture.id}`);
    const response=await request(path());
    assert.match(response.headers.get('cache-control'),/no-store/);
    const review=fixture.ok(response);
    assert.equal(review.canReviewAll,true); assert.equal(review.statusName,'Completed');
    assert.deepEqual(review.summary,{assigned:6,recorded:5,notRecorded:3,openVisits:0,needsReview:1});
    assert.equal(review.people.length,8);
    const person=id=>review.people.find(x=>x.employeeId===id);
    assert.equal(person(703).records[0].durationMinutes,4,'Time away and stale aggregate duration are excluded');
    assert.equal(person(703).records[0].visits.length,2);
    assert.equal(person(709).records[0].durationMinutes,1,'Fractional visits are added before rounding');
    assert.equal(person(709).employeeActive,false);
    assert.equal(person(705).needsReview,true); assert.equal(person(705).records.length,2);
    assert.equal(person(705).records[0].durationMinutes,8); assert.equal(person(705).records[0].source,'Manual');
    assert.deepEqual(person(704).records,[],'Missing records are not manufactured as absent');
    assert.equal(person(706).assignment,'Removed'); assert.equal(person(31).assignment,'Unassigned');
    assert.equal(person(31).records[0].statusName,'Remote attendance');
    assert.doesNotMatch(JSON.stringify(review),/Private administrator note|remarks|email|sessionId|connectionId|password/i);
    assert.equal(sql(`SELECT json_agg(a ORDER BY "MeetingAttendanceId") FROM "MeetingAttendance" a WHERE "MeetingOccurrenceId"=${fixture.id}`),before);
    const summary=fixture.ok(await request('MeetingAttendance/summary/'+fixture.id));
    assert.equal(summary.totalParticipants,6); assert.equal(summary.present,2); assert.equal(summary.absent,1); assert.equal(summary.late,1); assert.equal(summary.excused,1);
    assert.ok(Math.abs(summary.attendancePercentage-100/3)<0.001);
  });
  test('attendance review: owner, hosts and participants receive only their authorized scope',async()=>{
    for(const id of [701,702,708]) {const review=await read(fixture.users.get(id));assert.equal(review.canReviewAll,true);assert.equal(review.people.length,8);}
    const member=fixture.users.get(703);
    const review=fixture.ok(await member.request(path()+'?employeeId=701&canReviewAll=true'));
    assert.equal(review.canReviewAll,false); assert.deepEqual(review.people.map(x=>x.employeeId),[703]);
    assert.deepEqual(review.summary,{assigned:1,recorded:1,notRecorded:0,openVisits:0,needsReview:0});
    assert.equal(review.people[0].isYou,true);
    assert.equal((await fixture.users.get(707).request(path())).status,404);
    assert.equal((await authClient().request(path())).status,401);
    for(const id of [0,-1,99999999])assert.equal((await request('MeetingAttendance/review/'+id)).status,404);
    for(const client of [member,fixture.users.get(701),fixture.users.get(702)])for(const legacy of ['MeetingAttendance','MeetingAttendance/occurrence/'+fixture.id,'MeetingAttendance/summary/'+fixture.id])assert.equal((await client.request(legacy)).status,403);
    assert.equal((await member.request('MeetingAttendance/mark',{meetingOccurrenceId:fixture.id,employeeId:703,attendanceStatusId:111})).status,403);
  });
  test('attendance review: role and assignment changes revoke review privileges on the next request',async()=>{
    const host=fixture.assignments.get(702).meetingParticipantId, participant=fixture.assignments.get(703).meetingParticipantId;
    try {
      sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=92 WHERE "MeetingParticipantId"=${host}`);
      const own=await read(fixture.users.get(702)); assert.equal(own.canReviewAll,false); assert.deepEqual(own.people.map(x=>x.employeeId),[702]);
      sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingParticipantId"=${participant}`);
      assert.equal((await fixture.users.get(703).request(path())).status,404);
      assert.equal((await read()).people.find(x=>x.employeeId===703).assignment,'Removed');
    }finally{sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=91 WHERE "MeetingParticipantId"=${host};UPDATE "MeetingParticipant" SET "IsDeleted"='N' WHERE "MeetingParticipantId"=${participant}`);}
  });
  test('attendance review: open room visits use verified heartbeat time and close through the existing room lifecycle',async()=>{
    const {ok}=fixture;
    const meeting=ok(await request('MeetingOccurrence',{meetingSeriesId:fixture.series.meetingSeriesId,meetingCode:'REVIEW-LIVE',occurrenceDate:'2027-11-06',scheduledStartDateTime:'2027-11-06T09:00:00',scheduledEndDateTime:'2027-11-06T10:00:00',meetingStatusId:82}));
    const id=meeting.meetingOccurrenceId;
    ok(await request('MeetingParticipant',{meetingOccurrenceId:id,employeeId:703,participantRoleId:92,invitationStatusId:101,isRequired:'Y'}));
    ok(await request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:id}));
    const room=await connectRoom(apiUrl(),fixture.users.get(703));
    try {
      await room.join(id);await room.heartbeat();
      const review=ok(await fixture.users.get(703).request('MeetingAttendance/review/'+id));
      assert.equal(review.summary.openVisits,1);
      const entry=review.people[0].records[0],visit=entry.visits[0];
      assert.equal(visit.leftOn,null);assert.equal(entry.source,'Room');
      assert.equal(visit.durationSeconds,Math.floor((Date.parse(visit.lastSeenOn+'Z')-Date.parse(visit.joinedOn+'Z'))/1000));
      await room.leave();ok(await request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:id}));
      const ended=ok(await fixture.users.get(703).request('MeetingAttendance/review/'+id));
      assert.equal(ended.statusName,'Completed');assert.equal(ended.summary.openVisits,0);assert.ok(ended.people[0].records[0].visits[0].leftOn);
    }finally{await room.stop();}
    assert.equal((await read()).summary.openVisits,0,'Other occurrences remain isolated');
  });
}
