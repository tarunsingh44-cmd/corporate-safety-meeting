import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {meetingReportFixture} from './meeting-report-fixture.mjs';
import {connectRoom,eventually} from './room-client.mjs';
export function registerGuestTests(context){
 const {sql,authClient,apiUrl}=context;let f;const sockets=[];
 const connect=async(client,guest=true)=>{const r=await connectRoom(apiUrl(),client,{hubPath:guest?'/guestHub':'/callHub'});sockets.push(r);return r;};
 const create=async(name='External visitor')=>f.ok(await f.owner.request('MeetingGuests/'+f.id,{name,email:'visitor@example.invalid',accessHours:24}));
 const redeem=async(inv,client=authClient())=>{f.ok(await client.request('guest-access/session'));f.ok(await client.request('guest-access/redeem',{token:new URL(inv.link).hash.slice(1)}));return client;};
 after(async()=>{await Promise.allSettled(sockets.map(s=>s.stop()));});
 test('guest: planner ownership, validation and secret-free listing; no employee account is created',async()=>{
  f=await meetingReportFixture(context,9000);const before=sql('SELECT count(*) FROM "Employees"');
  assert.equal((await f.member.request('MeetingGuests/'+f.id)).status,403);
  assert.equal((await f.outsider.request('MeetingGuests/'+f.id)).status,404);
  for(const body of [{name:'',email:'x@example.invalid'},{name:'Visitor',email:'bad'},{name:'Visitor',email:'x@example.invalid',accessHours:169}]){
   assert.equal((await f.owner.request('MeetingGuests/'+f.id,body)).status,400);
  }
  const inv=await create();assert.match(new URL(inv.link).hash,/^#[0-9A-F]{64}$/);
  const page=f.ok(await f.owner.request('MeetingGuests/'+f.id));assert.equal(page.canInvite,true);assert.equal(page.guests[0].name,'External visitor');
  assert.ok(!JSON.stringify(page).match(/tokenHash|protectedToken|guest#/i));
  assert.notEqual(sql('SELECT "TokenHash" FROM "GuestInvitation" WHERE "Id"='+inv.id),new URL(inv.link).hash.slice(1));
  assert.equal(sql('SELECT count(*) FROM "Employees"'),before);
  assert.equal(sql('SELECT count(*) FROM "MeetingEmailDelivery" WHERE "GuestInvitationId"='+inv.id),'1');
 });
 test('guest: CSRF, single-use redemption and employee API isolation',async()=>{
  const inv=await create(),a=authClient(),b=authClient();for(const c of [a,b])f.ok(await c.request('guest-access/session'));
  const body={token:new URL(inv.link).hash.slice(1)};
  assert.equal((await a.request('guest-access/redeem',body,'POST',{csrf:false})).status,403);
  const results=await Promise.all([a.request('guest-access/redeem',body),b.request('guest-access/redeem',body)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);const guest=results[0].status===200?a:b;
  const session=f.ok(await guest.request('guest-access/session'));assert.equal(session.guest.guestId,inv.id);assert.equal(session.meeting.meetingOccurrenceId,f.id);
  assert.ok(Date.parse(session.guest.expiresAt)<=Date.now()+8*60*60*1000);
  for(const path of ['Employees','MeetingOccurrence/'+f.id,'MeetingMinutes/occurrence/'+f.id,'MeetingActions/'+f.id,'MeetingGuests/'+f.id,'MeetingInsights','accounts'])
    assert.equal((await guest.request(path)).status,401,path);
  assert.equal((await guest.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:f.id})).status,401);
  await assert.rejects(connect(guest,false),/401/);
  await assert.rejects(connect(f.member,true),/401/);
  const room=await connect(guest);await assert.rejects(room.join(f.id+100000),/not found/);
  const state=await room.join(f.id);assert.equal(state.canEnd,false);assert.equal(state.members.find(m=>m.isYou).guestId,inv.id);await room.stop();
 });
 test('guest: shared employee/guest media, chat, tab limits and separate visit records',async()=>{
  const inv=await create('<img src=x onerror=alert(1)>'),guest=await redeem(inv),a=await connect(guest),b=await connect(f.member,false);
  await a.join(f.id);await b.join(f.id);const aa=await a.connection.invoke('JoinMedia',true,true),bb=await b.connection.invoke('JoinMedia',true,true);
  assert.equal(aa.peers[0].guestId,inv.id);assert.notEqual(aa.peerId,bb.peerId);
  const received=[];b.connection.on('MediaSignal',(from,signal)=>received.push({from,signal}));
  await a.connection.invoke('SendMediaSignal',bb.peerId,{description:{type:'offer',sdp:'v=0\r\nGuest signaling contract'}});
  await eventually(()=>received.length===1,'Employee receives guest media signal');assert.equal(received[0].from,aa.peerId);
  await a.connection.invoke('SetPresentationState',true,true);
  await eventually(()=>b.updates.at(-1)?.mediaPeers.some(p=>p.guestId===inv.id&&p.screenOn),'Guest presentation reaches employee');
  await a.connection.invoke('SendChat','Guest <script>alert(1)</script>');
  const chat=await b.connection.invoke('ChatHistory');assert.equal(chat.at(-1).guestId,inv.id);assert.equal(chat.at(-1).name,'<img src=x onerror=alert(1)>');
  await b.connection.invoke('SendChat','Employee reply');assert.equal((await a.connection.invoke('ChatHistory')).at(-1).employeeId,9002);
  const tab=await connect(guest);await tab.join(f.id);await assert.rejects(tab.connection.invoke('JoinMedia',true,true),/another tab/);
  await a.leave();assert.equal(sql('SELECT count(*) FROM "GuestRoomVisit" WHERE "GuestId"='+inv.id+' AND "LeftOn" IS NULL'),'1');
  await tab.leave();await a.join(f.id);await a.leave();
  const row=f.ok(await f.owner.request('MeetingGuests/'+f.id)).guests.find(g=>g.id===inv.id);assert.equal(row.visits.length,2);assert.ok(row.visits.every(v=>v.leftOn));
  assert.equal(sql('SELECT count(*) FROM "MeetingAttendance" WHERE "EmployeeId"=0'),'0');
  await Promise.all([a.stop(),b.stop(),tab.stop()]);
 });
 test('guest: distinct guests have independent media identities and expired unused links cannot open',async()=>{
  const first=await create('Visitor One'),second=await create('Visitor Two');const a=await connect(await redeem(first)),b=await connect(await redeem(second));
  await a.join(f.id);await b.join(f.id);const aa=await a.connection.invoke('JoinMedia',true,true),bb=await b.connection.invoke('JoinMedia',true,true);
  assert.notEqual(aa.peerId,bb.peerId);assert.deepEqual(bb.peers.map(p=>p.guestId).sort((x,y)=>x-y),[first.id,second.id]);
  await Promise.all([a.stop(),b.stop()]);
  const expired=await create();sql('UPDATE "GuestInvitation" SET "ExpiresAt"=now()-interval \'1 second\' WHERE "Id"='+expired.id);
  const c=authClient();f.ok(await c.request('guest-access/session'));assert.equal((await c.request('guest-access/redeem',{token:new URL(expired.link).hash.slice(1)})).status,400);
 });
 test('guest: replaced and revoked links invalidate active sessions and signaling',async()=>{
  const inv=await create(),guest=await redeem(inv),room=await connect(guest);await room.join(f.id);await room.connection.invoke('JoinMedia',true,true);
  const next=f.ok(await f.owner.request('MeetingGuests/'+f.id+'/'+inv.id+'/link',{version:inv.version,accessHours:12}));
  assert.equal((await f.owner.request('MeetingGuests/'+f.id+'/'+inv.id+'/revoke',{version:inv.version})).status,409);
  await assert.rejects(room.connection.invoke('SendChat','old session'),/permission|room|not found/i);
  await eventually(()=>room.closed.length>0,'Replacing invitation removes active guest');
  assert.equal(f.ok(await guest.request('guest-access/session')).guest,null);
  const fresh=await redeem(next),r=await connect(fresh);await r.join(f.id);
  f.ok(await f.owner.request('MeetingGuests/'+f.id+'/'+inv.id+'/revoke',{version:next.version}));
  await assert.rejects(r.connection.invoke('JoinMedia',true,true),/permission|room|not found/i);
  await eventually(()=>r.closed.length>0,'Revoking removes active guest');
  assert.equal(f.ok(await fresh.request('guest-access/session')).guest,null);
  await Promise.all([r.stop(),room.stop()]);
 });
 test('guest: expiration, explicit logout, meeting end and stale presence close visits',async()=>{
  let inv=await create(),guest=await redeem(inv),room=await connect(guest);await room.join(f.id);
  sql('UPDATE "GuestRoomPresence" SET "LastSeenOn"=timezone(\'UTC\',now())-interval \'2 minutes\' WHERE "GuestId"='+inv.id);
  await eventually(()=>room.closed.length>0,'Lease timeout closes guest connection');await room.stop();
  inv=await create();guest=await redeem(inv);room=await connect(guest);await room.join(f.id);
  sql('UPDATE "GuestSession" SET "ExpiresAt"=now()-interval \'1 second\' WHERE "GuestId"='+inv.id);
  await eventually(()=>room.closed.length>0,'Session expiry removes guest');await room.stop();
  inv=await create();guest=await redeem(inv);room=await connect(guest);await room.join(f.id);f.ok(await guest.request('guest-access/logout',{}));
  await eventually(()=>room.closed.length>0,'Guest logout removes presence');await room.stop();
  const unopened=await create();inv=await create();guest=await redeem(inv);room=await connect(guest);await room.join(f.id);
  f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:f.id}));
  await eventually(()=>room.closed.includes('MeetingEnded'),'Ending meeting removes guest');
  assert.equal(sql('SELECT count(*) FROM "GuestRoomVisit" WHERE "MeetingOccurrenceId"='+f.id+' AND "LeftOn" IS NULL'),'0');
  assert.equal((await f.owner.request('MeetingGuests/'+f.id,{name:'Too late',email:'late@example.invalid'})).status,409);
  const c=authClient();f.ok(await c.request('guest-access/session'));assert.equal((await c.request('guest-access/redeem',{token:new URL(unopened.link).hash.slice(1)})).status,409);
  await room.stop();
 });
}
