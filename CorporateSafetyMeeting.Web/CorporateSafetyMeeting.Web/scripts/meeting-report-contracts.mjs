import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isolatedFetch} from './auth-client.mjs';
import {parseAttendanceCsv} from './attendance-report-contracts.mjs';
import {meetingReportFixture} from './meeting-report-fixture.mjs';
export function registerMeetingReportTests(context) {
  const {request,sql,authClient,apiUrl}=context; let f;
  const path=()=> 'MeetingReports/'+f.id;
  const file=async(kind,c=f.owner)=>{const r=await isolatedFetch(apiUrl()+'/api/'+path()+'/'+kind,{headers:c.headers()});return {status:r.status,headers:r.headers,text:await r.text()};};
  test('meeting reports: private drafts stay restricted while actions and agenda are visible to attendees',async()=>{
    f=await meetingReportFixture(context);
    const owner=f.ok(await f.owner.request(path())),member=f.ok(await f.member.request(path()));
    assert.match(owner.minutes.summary,/Private draft/);assert.equal(owner.minutes.final,false);
    assert.equal(member.minutes,null);assert.equal(member.actions.length,1);assert.equal(member.agenda.length,1);
    assert.equal(member.actions[0].overdue,true);assert.equal(member.scope,'Participant');
    assert.doesNotMatch(JSON.stringify(owner),/"version"|passwordHash|sourceToken|sessionId/);
    assert.equal((await file('minutes.html',f.member)).status,404);
    assert.doesNotMatch((await file('summary.html',f.member)).text,/Private draft/);
  });
  test('meeting reports: HTML escapes content and CSV protects formula-like cells, multiline text and numeric IDs',async()=>{
    const html=await file('minutes.html');assert.equal(html.status,200);assert.match(html.headers.get('content-type'),/text\/html/);
    assert.match(html.headers.get('cache-control'),/no-store/);assert.equal(html.headers.get('x-content-type-options'),'nosniff');
    assert.match(html.headers.get('content-disposition'),/attachment; filename=meeting-\d+-\d{8}-\d{6}-minutes.html/);
    assert.match(html.text,/DRAFT - not approved/);assert.doesNotMatch(html.text,/<script>|<img/);
    assert.match(html.text,/&lt;script&gt;/);assert.match(html.text,/&lt;img/);
    const csv=await file('actions.csv');assert.match(csv.headers.get('content-type'),/text\/csv/);
    const rows=parseAttendanceCsv(csv.text).rows;assert.equal(rows.length,1);
    assert.equal(rows[0].Description,'\'  =HYPERLINK("https://example.invalid")\nSecond line');
    assert.equal(rows[0]['Meeting ID'],String(f.id));assert.equal(rows[0].Overdue,'Yes');assert.match(rows[0]['Snapshot UTC'],/Z$/);
  });
  test('meeting reports: approval publishes the current revision and reopening immediately removes attendee exports',async()=>{
    f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:f.id}));
    let m=f.ok(await f.owner.request('MeetingMinutes/'+f.minutes.meetingMinutesId+'/finalize',{version:f.minutes.version}));
    assert.equal(f.ok(await f.member.request(path())).minutes.final,true);assert.equal((await file('minutes.html',f.member)).status,200);
    f.ok(await request('MeetingMinutes/'+m.meetingMinutesId+'/reopen',{version:m.version,reason:'Correct the training decision.'}));
    assert.equal(f.ok(await f.member.request(path())).minutes,null);assert.equal((await file('minutes.html',f.member)).status,404);
    assert.equal(f.ok(await f.owner.request(path())).minutes.final,false);
  });
  test('meeting reports: downloads reread data, exclude deleted actions and do not write audits',async()=>{
    const before=sql(`SELECT count(*) FROM "MeetingAuditLog" WHERE "MeetingOccurrenceId"=${f.id}`);
    sql(`UPDATE "MeetingActionItem" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${f.id}`);
    assert.equal(parseAttendanceCsv((await file('actions.csv')).text).rows.length,0);
    assert.equal(f.ok(await f.owner.request(path())).actions.length,0);
    assert.equal(sql(`SELECT count(*) FROM "MeetingAuditLog" WHERE "MeetingOccurrenceId"=${f.id}`),before);
  });
  test('meeting reports: anonymous, outsiders and removed attendees cannot preview or export',async()=>{
    for(const c of [f.outsider,authClient()]) {
      const expected=c===f.outsider?404:401;assert.equal((await c.request(path())).status,expected);
      for(const kind of ['minutes.html','summary.html','actions.csv']) assert.equal((await file(kind,c)).status,expected);
    }
    assert.equal((await file('unknown.html')).status,404);assert.equal((await f.owner.request('MeetingReports/99999999')).status,404);
    sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingParticipantId"=${f.assignment.meetingParticipantId}`);
    assert.equal((await f.member.request(path())).status,404);
    assert.equal((await file('actions.csv',f.member)).status,404);
  });
}
