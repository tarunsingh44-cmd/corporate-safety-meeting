import assert from 'node:assert/strict';import {test} from 'node:test';import {createServer} from 'node:net';import {once} from 'node:events';import {readdir,readFile} from 'node:fs/promises';import {join} from 'node:path';
import {invitationsFixture} from './invitations-fixture.mjs';
export function registerEmailTests(context){
 const {request,sql,authClient,emailDirectory,reconfigure}=context;let f;
 const status=async()=>f.ok(await f.owner.request('MeetingEmail/'+f.initial.meetingOccurrenceId));
 async function wait(check){for(let i=0;i<100;i++){const p=await status();if(check(p))return p;await new Promise(r=>setTimeout(r,200));}throw new Error('Email worker did not reach expected state');}
 test('email: new notifications create local captures with one recipient each and readable content',async()=>{
  f=await invitationsFixture(context,8900);f.ok(await f.publish());
  const p=await wait(p=>p.items.length===2&&p.items.every(m=>m.state==='Captured'));assert.equal(p.mode,'Pickup');
  for(const m of p.items){const dir=join(emailDirectory,String(m.id)),names=await readdir(dir);assert.equal(names.length,1);
    const text=await readFile(join(dir,names[0]),'utf8');assert.match(text,/To: (mira|daniel)@example.invalid/);assert.match(text,/Content-Type: text\/plain/);
    const preview=f.ok(await f.owner.request('MeetingEmail/'+f.initial.meetingOccurrenceId+'/'+m.id));assert.match(preview.textBody,/Asia\/Kolkata/);assert.match(preview.textBody,/\/inbox/);assert.equal(m.attempts,1);
  }
  assert.equal((await f.member.request('MeetingEmail/'+f.initial.meetingOccurrenceId)).status,403);
  assert.equal((await f.outsider.request('MeetingEmail/'+f.initial.meetingOccurrenceId)).status,404);
  assert.equal((await authClient().request('MeetingEmail/'+f.initial.meetingOccurrenceId)).status,401);
  assert.equal((await f.owner.request('MeetingEmail/'+f.initial.meetingOccurrenceId+'/'+p.items[0].id+'/retry',{})).status,409);
  f.ok(await f.publish());assert.equal((await status()).items.length,2,'Republishing does not duplicate mail');
 });
 test('email: manual reminders, changed schedules and cancellation queue separate messages',async()=>{
  const inv=f.ok(await f.owner.request('invitations/occurrence/'+f.initial.meetingOccurrenceId));
  f.ok(await f.owner.request('invitations/occurrence/'+f.initial.meetingOccurrenceId+'/remind',{invitationId:inv.invitationId}));
  await wait(p=>p.items.filter(m=>m.kind==='Reminder'&&m.state==='Captured').length===2);
  f.ok(await f.owner.request('MeetingOccurrence/RescheduleMeeting',{meetingOccurrenceId:f.initial.meetingOccurrenceId,scheduledStartDateTime:'2028-02-01T11:00:00',scheduledEndDateTime:'2028-02-01T12:00:00',physicalLocation:'New room'}));
  let p=await wait(p=>p.items.filter(m=>m.kind==='Changed'&&m.state==='Captured').length===2);
  const preview=f.ok(await f.owner.request('MeetingEmail/'+f.initial.meetingOccurrenceId+'/'+p.items.find(m=>m.kind==='Changed').id));assert.match(preview.textBody,/11:00/);
  f.ok(await f.owner.request('MeetingOccurrence/CancelMeeting',{meetingOccurrenceId:f.initial.meetingOccurrenceId,cancellationReason:'Training moved to a later cycle.'}));
  await wait(p=>p.items.filter(m=>m.kind==='Cancelled'&&m.state==='Captured').length===2);
 });
 test('email: revoked recipients and stale invitations are skipped before delivery',async()=>{
  await reconfigure({CSM_TEST_MAIL_MODE:'Disabled'});const m=await f.meeting();f.ok(await f.publish(m));
  sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${m.meetingOccurrenceId} AND "EmployeeId"=8902;
    UPDATE "Employees" SET "Email"='bad address' WHERE "EmployeeId"=8903;`);
  await reconfigure({CSM_TEST_MAIL_MODE:'Pickup'});
  for(let i=0;i<100;i++){const p=f.ok(await f.owner.request('MeetingEmail/'+m.meetingOccurrenceId));if(p.items.every(x=>x.state==='Skipped'))return;await new Promise(r=>setTimeout(r,150));}
  assert.fail('Ineligible messages were not skipped');
 });
 test('email: SMTP sends to a loopback test server and retryable failures never claim delivery',{timeout:45000},async()=>{
  const messages=[];let reject=true;const sockets=new Set();
  const server=createServer(socket=>{sockets.add(socket);socket.on('error',()=>{});socket.on('close',()=>sockets.delete(socket));socket.setEncoding('utf8');socket.write('220 localhost test SMTP\r\n');
    let buffer='',data=false,body='';
    socket.on('data',chunk=>{buffer+=chunk;let end;while((end=buffer.indexOf('\r\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+2);
      if(data){if(line==='.'){data=false;if(reject)socket.write('451 Temporary synthetic failure\r\n');else{messages.push(body);socket.write('250 Accepted locally\r\n');}body='';}else body+=line+'\r\n';}
      else if(/^EHLO|^HELO/.test(line))socket.write('250 localhost\r\n');
      else if(/^MAIL|^RCPT|^RSET/.test(line))socket.write('250 OK\r\n');
      else if(line==='DATA'){data=true;socket.write('354 End with dot\r\n');}
      else if(line==='QUIT'){socket.write('221 Bye\r\n');socket.end();}
      else socket.write('250 OK\r\n');
    }});
  });server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    await reconfigure({CSM_TEST_MAIL_MODE:'Smtp',CSM_TEST_MAIL_PORT:String(server.address().port)});
    sql('UPDATE "Employees" SET "Email"=\'mira@example.invalid\' WHERE "EmployeeId"=8902');
    const m=await f.meeting();f.ok(await f.publish(m,{participantIds:[m.participants[0].meetingParticipantId]}));
    let row;
    for(let i=0;i<100;i++){row=f.ok(await f.owner.request('MeetingEmail/'+m.meetingOccurrenceId)).items[0];if(row?.attempts===1)break;await new Promise(r=>setTimeout(r,150));}
    assert.equal(row.state,'Pending');assert.equal(messages.length,0);
    reject=false;sql(`UPDATE "MeetingEmailDelivery" SET "NextAttemptOn"=timezone('UTC',now()) WHERE "Id"=${row.id}`);
    for(let i=0;i<100;i++){row=f.ok(await f.owner.request('MeetingEmail/'+m.meetingOccurrenceId)).items[0];if(row.state==='Sent')break;await new Promise(r=>setTimeout(r,150));}
    assert.equal(row.state,'Sent');assert.equal(row.attempts,2);assert.equal(messages.length,1);assert.match(messages[0],/To: mira@example.invalid/);
  }finally{try{await reconfigure({CSM_TEST_MAIL_MODE:'Pickup'});}finally{for(const s of sockets)s.destroy();await new Promise(r=>server.close(r));}}
 });
}
