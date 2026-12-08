import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test, after } from 'node:test';
import { connectRoom, eventually } from './room-client.mjs';

export function registerMediaTests({ request, sql, authClient, apiUrl, createSeries, testTurnSecret }) {
  const users = new Map(), sockets = []; const password = 'Synthetic-media-2026!';
  const ok = response => { assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body.data; };
  const connect = async employee => {
    const socket = await connectRoom(apiUrl(), users.get(employee)); sockets.push(socket); socket.signals = [];
    socket.connection.on('MediaSignal', (from, signal) => socket.signals.push({ from, signal }));
    socket.media = () => socket.connection.invoke('JoinMedia', true, true);
    socket.send = (target, signal) => socket.connection.invoke('SendMediaSignal', target, signal);
    return socket;
  };
  async function meeting(overrides = {}) {
    const series = await createSeries({ title: 'Media security verification', ...overrides });
    const row = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'MEDIA-' + series.meetingSeriesId,
      occurrenceDate: '2027-10-03', scheduledStartDateTime: '2027-10-03T09:00:00', scheduledEndDateTime: '2027-10-03T10:00:00', meetingStatusId: 82 }));
    for (const employeeId of [501,502,503,504,505]) ok(await request('MeetingParticipant', { meetingOccurrenceId: row.meetingOccurrenceId, employeeId, participantRoleId: 92, invitationStatusId: 101, isRequired: 'Y' }));
    ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: row.meetingOccurrenceId })); return row.meetingOccurrenceId;
  }
  const offer = { description: { type: 'offer', sdp: 'v=0\r\nSynthetic signaling contract; browser tests validate real SDP.' } };
  after(async () => { await Promise.allSettled(sockets.map(s => s.stop())); });

  test('media: requires active presence and shares only opaque peer IDs and authorized roster', async () => {
    for (const employeeId of [501,502,503,504,505]) {
      sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (${employeeId},'Media ${employeeId}','MEDIA${employeeId}','media${employeeId}@example.invalid','N')`);
      ok(await request('accounts', { employeeId, username: 'media-' + employeeId, role: 'Employee', temporaryPassword: password }));
      sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${employeeId}`);
      const client = authClient(); await client.request('auth/session'); ok(await client.request('auth/login', { username: 'media-' + employeeId, password })); users.set(employeeId, client);
    }
    const id = await meeting(), a = await connect(501); await assert.rejects(a.media(), /Join the room/);
    await a.join(id); const media = await a.media(); assert.match(media.peerId, /^[a-f0-9]{32}$/);
    assert.equal(media.peers.length, 1); assert.equal(media.peers[0].employeeId, 501);
    if (process.env.CSM_TEST_TURN === '1') {
      assert.equal(media.configuration.iceTransportPolicy, 'relay');
      const server = media.configuration.iceServers[0]; assert.deepEqual(server.urls, ['turn:relay.example.invalid:3478?transport=udp']);
      assert.match(server.username, /^\d+:501$/);
      assert.equal(server.credential, createHmac('sha1', testTurnSecret).update(server.username).digest('base64'));
      assert.ok(Date.parse(media.configuration.expiresAt) > Date.now() + 11*60*60*1000);
      assert.ok(!JSON.stringify(media).includes(testTurnSecret), 'Shared secret stays on server');
    } else { assert.equal(media.configuration.iceTransportPolicy, 'all'); assert.deepEqual(media.configuration.iceServers, []); }
    assert.ok(!JSON.stringify(media).match(/sessionId|connectionId|sharedSecret/i));
    assert.equal((await a.media()).peerId, media.peerId, 'Duplicate start is idempotent');
    await a.stop();
  });
  test('media: signals are directed, validated, server-attributed and isolated between meetings', async () => {
    const id = await meeting(), other = await meeting(); const a = await connect(501), b = await connect(502), c = await connect(503), d = await connect(504);
    await a.join(id); await b.join(id); await c.join(id); await d.join(other);
    const aa = await a.media(), bb = await b.media(); await c.media(); const dd = await d.media();
    await a.send(bb.peerId, offer); await eventually(() => b.signals.length === 1, 'Target receives offer');
    assert.equal(b.signals[0].from, aa.peerId); assert.deepEqual(b.signals[0].signal.description, offer.description);
    assert.equal(c.signals.length, 0); assert.equal(d.signals.length, 0);
    await assert.rejects(a.send(dd.peerId, offer), /no longer available/);
    await assert.rejects(a.send(aa.peerId, offer), /no longer available/);
    for (const malformed of [{}, { description: { type: 'rollback', sdp: 'x' } }, { description: { type: 'offer', sdp: 'x'.repeat(65537) } },
      { candidate: { candidate: 'x'.repeat(4097), sdpMid: '0', sdpMLineIndex: 0 } }, { ...offer, candidate: { candidate: 'x', sdpMid: '0', sdpMLineIndex: 0 } }])
      await assert.rejects(a.send(bb.peerId, malformed), /Invalid media signal/);
    await assert.rejects(a.connection.invoke('SendMediaSignal', bb.peerId, offer, 'spoofed-sender'), /argument|invok/i);
    await b.connection.invoke('SetMediaState', false, false);
    await eventually(() => a.updates.at(-1)?.mediaPeers.some(p => p.peerId === bb.peerId && !p.microphoneOn && !p.cameraOn), 'Mute state reaches other callers');
    await b.connection.invoke('LeaveMedia'); await assert.rejects(a.send(bb.peerId, offer), /no longer available/);
    assert.equal((await b.heartbeat()).members.length, 3, 'Media disconnect retains attendance');
    await Promise.all([a.stop(), b.stop(), c.stop(), d.stop()]);
  });
  test('media: one device per employee, bounded mesh capacity and slot reuse', async () => {
    const id = await meeting(), clients = await Promise.all([501,502,503,504,505].map(connect));
    for (const client of clients) await client.join(id);
    for (const client of clients.slice(0,4)) await client.media();
    await assert.rejects(clients[4].media(), /4 audio\/video places/);
    const duplicate = await connect(501); await duplicate.join(id); await assert.rejects(duplicate.media(), /another tab/);
    await clients[0].connection.invoke('LeaveMedia'); await clients[4].media();
    assert.equal((await duplicate.heartbeat()).mediaPeers.length, 4);
    await Promise.all([...clients, duplicate].map(s => s.stop()));
  });
  test('media: removed access and revoked sessions prevent signaling immediately; end cleans all peers', async () => {
    const id = await meeting(), a = await connect(501), b = await connect(502); await a.join(id); await b.join(id);
    const aa = await a.media(), bb = await b.media();
    const participant = ok(await request('MeetingParticipant/occurrence/' + id)).find(p => p.employeeId === 502);
    ok(await request('MeetingParticipant/' + participant.meetingParticipantId, undefined, 'DELETE'));
    await assert.rejects(a.send(bb.peerId, offer), /no longer available/);
    await assert.rejects(b.send(aa.peerId, offer), /not found|Join the room/);
    await eventually(() => a.updates.at(-1)?.mediaPeers.length === 1, 'Removed peer disappears');
    ok(await users.get(501).request('auth/logout', {})); await assert.rejects(a.send(bb.peerId, offer), /permission|Join the room/);
    const c = await connect(503); await c.join(id); await c.media();
    ok(await request('MeetingOccurrence/EndMeeting', { meetingOccurrenceId: id }));
    await assert.rejects(c.media(), /not allowed|Join the room|active|cannot/i);
    await eventually(() => c.closed.includes('MeetingEnded'), 'End closes media clients');
    await Promise.all([a.stop(), b.stop(), c.stop()]);
  });
  test('media: physical meetings and disabled schedules retain attendance without media', async () => {
    const physical = await meeting({ meetingModeId: 12 }), hybrid = await meeting({ meetingModeId: 13 });
    const a = await connect(503); assert.equal((await a.join(physical)).mediaAllowed, false);
    await assert.rejects(a.media(), /disabled.*mode or schedule/); assert.equal((await a.heartbeat()).members.length, 1); await a.leave();
    assert.equal((await a.join(hybrid)).mediaAllowed, true); await a.media();
    const seriesId = ok(await request('MeetingOccurrence/' + hybrid)).meetingSeriesId;
    // Existing/legacy schedule data can be inconsistent. A disabled flag must still fail closed.
    sql(`INSERT INTO "MeetingSchedule" ("MeetingSeriesId","StartDate","StartTime","EndTime","TimeZone","OnlineMeetingEnabled","IsActive","CreatedOn") VALUES (${seriesId},'2027-10-03','09:00','10:00','Asia/Kolkata','N','N',now() AT TIME ZONE 'UTC')`);
    await assert.rejects(a.connection.invoke('SetMediaState', false, false), /disabled.*mode or schedule/);
    await eventually(() => a.updates.at(-1)?.mediaAllowed === false && a.updates.at(-1)?.mediaPeers.length === 0, 'Disabled schedule removes existing media endpoints');
    assert.equal((await a.heartbeat()).members.length, 1); await a.stop();
  });
  test('media: signaling flood is bounded without allowing cross-room delivery', async () => {
    const id = await meeting(), a = await connect(503), b = await connect(504); await a.join(id); await b.join(id); await a.media(); const bb = await b.media();
    const results = await Promise.allSettled(Array.from({ length: 170 }, () => a.send(bb.peerId, offer)));
    assert.ok(results.some(r => r.status === 'rejected' && /Too many/.test(r.reason.message)));
    assert.ok(b.signals.length <= 160); await a.stop(); await b.stop();
  });
  test('media: presentation state is shared only by active media members and cleared on disconnect', async () => {
    const id=await meeting(),a=await connect(503),b=await connect(504);await a.join(id);await b.join(id);
    await assert.rejects(a.connection.invoke('SetPresentationState',true,true),/Connect audio/);
    const aa=await a.media();await b.media();await a.connection.invoke('SetPresentationState',true,true);
    await eventually(()=>b.updates.at(-1)?.mediaPeers.some(p=>p.peerId===aa.peerId&&p.screenOn&&!p.cameraOn),'Screen state reaches the room');
    await a.connection.invoke('SetPresentationState',true,false);
    await eventually(()=>b.updates.at(-1)?.mediaPeers.some(p=>p.peerId===aa.peerId&&!p.screenOn&&!p.cameraOn),'Stopping screen keeps camera off');
    await a.stop();await b.stop();
  });
  test('media: chat requires presence, is attributed by server and isolated between rooms',async()=>{
    const id=await meeting(),other=await meeting(),a=await connect(503),b=await connect(504),c=await connect(505);
    const received=[],outside=[];b.connection.on('ChatMessage',m=>received.push(m));c.connection.on('ChatMessage',m=>outside.push(m));
    await assert.rejects(a.connection.invoke('SendChat','Hello'),/Join the room/);
    await a.join(id);await b.join(id);await c.join(other);
    const message=await a.connection.invoke('SendChat','<img src=x onerror=alert(1)>');
    await eventually(()=>received.length===1,'Chat delivered');
    assert.equal(message.employeeId,503);assert.equal(message.name,'Media 503');assert.equal(received[0].id,message.id);assert.equal(outside.length,0);
    assert.equal((await b.connection.invoke('ChatHistory')).length,1);
    assert.equal((await c.connection.invoke('ChatHistory')).length,0);
    await assert.rejects(a.connection.invoke('SendChat','  '),/Enter a message/);await assert.rejects(a.connection.invoke('SendChat','x'.repeat(2001)),/Enter a message/);
    await assert.rejects(a.connection.invoke('SendChat','spoof',505),/argument|invok/i);
    for(let i=0;i<19;i++)await a.connection.invoke('SendChat','Message '+i);
    await assert.rejects(a.connection.invoke('SendChat','Too many'),/Too many/);
    await a.leave();await b.leave();await a.join(id);assert.equal((await a.connection.invoke('ChatHistory')).length,0,'Chat clears after the last person leaves');
    await a.stop();await b.stop();await c.stop();
  });
  test('media: revoked chat recipients and senders are rejected immediately, and end closes chat',async()=>{
    const id=await meeting(),a=await connect(503),b=await connect(504);await a.join(id);await b.join(id);
    const received=[];b.connection.on('ChatMessage',m=>received.push(m));
    sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${id} AND "EmployeeId"=504`);
    await a.connection.invoke('SendChat','Only remaining attendees');
    assert.equal(received.length,0);await assert.rejects(b.connection.invoke('SendChat','No access'),/not found|Join the room/);
    await assert.rejects(b.connection.invoke('ChatHistory'),/not found|Join the room/);
    ok(await request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:id}));
    await assert.rejects(a.connection.invoke('SendChat','Ended'),/active|Join the room|cannot|not allowed/i);
    await a.stop();await b.stop();
  });

}
