import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import { mediaBrowser } from './media-browser.mjs';

export async function verifyWebRtc({ apiUrl, request, createSeries, sql, browserOptions = {} }) {
  const ok = result => { assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body.data; };
  const password = 'Synthetic-browser-media-2026!';
  const series = await createSeries({ title: 'Safety team video conference' });
  const meeting = ok(await request('MeetingOccurrence', { meetingSeriesId: series.meetingSeriesId, meetingCode: 'WEBRTC-' + series.meetingSeriesId,
    occurrenceDate: '2027-10-04', scheduledStartDateTime: '2027-10-04T09:00:00', scheduledEndDateTime: '2027-10-04T10:00:00', meetingStatusId: 82 }));
  const id = meeting.meetingOccurrenceId;
  for (const [employeeId, name] of [[601,'Asha Rao'],[602,'Daniel Thomas'],[603,'Mira Patel']]) {
    sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (${employeeId},'${name}','WEBRTC${employeeId}','webrtc${employeeId}@example.invalid','N')`);
    ok(await request('accounts', { employeeId, username: 'webrtc-' + employeeId, role: 'Employee', temporaryPassword: password }));
    sql(`UPDATE "AppAccount" SET "MustChangePassword"=false WHERE "EmployeeId"=${employeeId}`);
    ok(await request('MeetingParticipant', { meetingOccurrenceId: id, employeeId, participantRoleId: employeeId === 601 ? 91 : 92, invitationStatusId: 101, isRequired: 'Y' }));
  }
  ok(await request('MeetingOccurrence/StartMeeting', { meetingOccurrenceId: id }));
  const browsers = [];
  const relayTransport = process.env.CSM_TURN_RELAY_URL ? process.env.CSM_TURN_TRANSPORT : null;
  const routeHistory = [];
  const verifyRoutes = async (clients, connections, phase) => {
    if (!relayTransport) return;
    for (const browser of clients) {
      let routes=[];const deadline=Date.now()+15000;
      do{
        routes = await browser.evaluate(`(async()=>{const result=[];for(const pc of window.testPeers.filter(p=>p.connectionState==='connected')){const stats=await pc.getStats();for(const t of stats.values()){if(t.type!=='transport'||!t.selectedCandidatePairId)continue;const pair=stats.get(t.selectedCandidatePairId);const local=stats.get(pair.localCandidateId),remote=stats.get(pair.remoteCandidateId);result.push({policy:pc.getConfiguration().iceTransportPolicy,localType:local.candidateType,remoteType:remote.candidateType,relayProtocol:local.relayProtocol,state:pair.state,bytesSent:pair.bytesSent,bytesReceived:pair.bytesReceived});}}return result;})()`);
        if(routes.length===connections&&routes.every(r=>r.state==='succeeded'))break;
        await new Promise(r=>setTimeout(r,100));
      }while(Date.now()<deadline);
      assert.equal(routes.length,connections,phase+': selected route for every connection');
      for(const route of routes){assert.equal(route.policy,'relay');assert.equal(route.localType,'relay');assert.equal(route.remoteType,'relay');assert.equal(route.relayProtocol,relayTransport);assert.equal(route.state,'succeeded');}
      routeHistory.push({phase,routes});
    }
  };
  const rejectCredentials = async browser => {
    if(!relayTransport)return;
    const username=Math.floor(Date.now()/1000-60)+':601';
    const expired={username,credential:createHmac('sha1',process.env.CSM_TURN_RELAY_SECRET).update(username).digest('base64')};
    for(const override of [{credential:'deliberately-incorrect-test-password'},expired]){
      const result=await browser.evaluate(`(async()=>{const active=window.testPeers.find(p=>p.connectionState==='connected');const config=active.getConfiguration();const pc=new RTCPeerConnection({...config,iceServers:config.iceServers.map(s=>({...s,...${JSON.stringify(override)}}))});let candidates=0;const errors=[];pc.onicecandidate=e=>{if(e.candidate)candidates++;};pc.onicecandidateerror=e=>errors.push(e.errorCode);try{pc.addTransceiver('audio');await pc.setLocalDescription();await new Promise(r=>setTimeout(r,5000));return {candidates,errors};}finally{pc.close();}})()`);
      assert.equal(result.candidates,0,'Invalid/expired TURN credentials cannot allocate a relay');
      assert.ok(result.errors.length>0,'Browser reports TURN authentication failure');
    }
  };
  const stats = browser => browser.evaluate(`(async()=>{const result={audioBytes:0,videoBytes:0,frames:0,audioEnergy:0,audioSent:0,videoSent:0};for(const pc of window.testPeers.filter(p=>p.connectionState!=='closed')){for(const s of (await pc.getStats()).values()){if(s.type==='inbound-rtp'){if(s.kind==='audio'){result.audioBytes+=s.bytesReceived||0;result.audioEnergy+=s.totalAudioEnergy||0;}if(s.kind==='video'){result.videoBytes+=s.bytesReceived||0;result.frames+=s.framesDecoded||0;}}if(s.type==='outbound-rtp'){if(s.kind==='audio')result.audioSent+=s.bytesSent||0;if(s.kind==='video')result.videoSent+=s.bytesSent||0;}}}return result;})()`);
  const connected = count => `window.testPeers.filter(p=>p.connectionState==='connected').length===${count}`;
  const cleared = `window.testTracks.every(t=>t.readyState==='ended') && window.testPeers.every(p=>p.connectionState==='closed') && document.querySelectorAll('video').length===0`;
  try {
    for (const employeeId of [601,602,603]) {
      const b = await mediaBrowser(apiUrl, String(employeeId), {...browserOptions,captureScreen:true}); browsers.push(b);
      await b.send('Page.navigate', { url: b.appUrl + 'meeting-room/' + id }); await b.waitFor(`!!document.querySelector('#username')`);
      await b.input('username', 'webrtc-' + employeeId); await b.input('password', password); await b.click('Sign in');
      await b.waitFor(`Array.from(document.querySelectorAll('button')).some(x=>x.textContent.trim()==='Join room'&&!x.disabled)`); await b.click('Join room'); await b.waitFor(`document.body.innerText.includes('Connect camera & mic')`);
      assert.equal(await b.evaluate('window.testTracks.length'), 0, 'Joining attendance never captures devices');
      if (browserOptions.useProxy) assert.equal(await b.evaluate('window.testSockets.filter(s=>s.readyState===WebSocket.OPEN).length'), 1, 'Room signaling uses a real WebSocket through the development proxy');
    }
    const [a,b,c] = browsers;
    // Controlled permission-denied path; no backend media slot or live devices are left behind.
    await c.evaluate(`window.testOriginalCapture=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Test permission denied','NotAllowedError'))`);
    await c.click('Connect camera & mic'); await c.waitFor(`document.body.innerText.includes('permission was denied')`);
    assert.equal(await c.evaluate('window.testTracks.length'), 0); await c.evaluate('navigator.mediaDevices.getUserMedia=window.testOriginalCapture');
    // Start simultaneously, exercising glare handling with real SDP and ICE.
    await Promise.all([a.click('Connect camera & mic'), b.click('Connect camera & mic')]);
    await Promise.all([a.waitFor(connected(1)), b.waitFor(connected(1))]);
    for (const browser of [a,b]) await browser.waitFor(`Array.from(document.querySelectorAll('video')).filter(v=>!v.muted&&v.videoWidth>0&&v.readyState>=2).length===1`);
    const before = await Promise.all([stats(a), stats(b)]); await new Promise(r => setTimeout(r, 3000)); const after = await Promise.all([stats(a), stats(b)]);
    for (let i=0;i<2;i++) {
      assert.ok(after[i].audioBytes > before[i].audioBytes, 'Incoming audio bytes increase');
      assert.ok(after[i].audioEnergy > before[i].audioEnergy, 'Actual remote audio energy increases');
      assert.ok(after[i].frames > before[i].frames, 'Remote video frames decode');
      assert.ok(after[i].audioSent > 0 && after[i].videoSent > 0, 'Both browsers transmit audio and video');
    }
    await verifyRoutes([a,b],1,'two callers');
    await rejectCredentials(a);
    await a.click('Mute microphone'); await a.waitFor(`window.testTracks.filter(t=>t.kind==='audio'&&t.readyState==='live').every(t=>!t.enabled)`);
    await b.waitFor(`Array.from(document.querySelectorAll('app-media-tile')).some(t=>t.innerText.includes('Asha Rao')&&t.innerText.includes('Muted'))`);
    await new Promise(r=>setTimeout(r,500)); const mutedBefore=await stats(b); await new Promise(r=>setTimeout(r,1500)); const mutedAfter=await stats(b);
    assert.ok(mutedAfter.audioEnergy-mutedBefore.audioEnergy<0.0001, 'Muted microphone transmits silence');
    await a.click('Turn microphone on');
    await a.click('Turn camera off'); await a.waitFor(`window.testTracks.filter(t=>t.kind==='video').every(t=>t.readyState==='ended')`);
    await b.waitFor(`Array.from(document.querySelectorAll('app-media-tile')).some(t=>t.innerText.includes('Asha Rao')&&t.innerText.includes('Camera off'))`);
    await a.click('Turn camera on'); await a.waitFor(`window.testTracks.some(t=>t.kind==='video'&&t.readyState==='live')`);
    await b.waitFor(`Array.from(document.querySelectorAll('app-media-tile')).some(t=>t.innerText.includes('Asha Rao')&&t.innerText.includes('Camera on'))`);
    const resumedBefore=await stats(b); await new Promise(r=>setTimeout(r,1000)); assert.ok((await stats(b)).frames>resumedBefore.frames, 'Camera resumes decoded frames');
    // Live chat is rendered as text and delivered to other joined room members.
    await a.input('chat-message','Training starts at 10. <img src=x onerror=alert(1)>');await a.click('Send message');
    await b.waitFor("document.querySelector('app-room-chat')?.innerText.includes('Training starts at 10.')");
    assert.equal(await b.evaluate("!!document.querySelector('app-room-chat img')"),false);
    // Exercise the actual display-capture API with Chrome's synthetic screen and a user gesture.
    await a.send('Runtime.evaluate',{expression:"[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Share screen').click()",userGesture:true});
    await a.waitFor("document.body.innerText.includes('Stop sharing')");
    await b.waitFor("[...document.querySelectorAll('app-media-tile')].some(t=>t.innerText.includes('Asha Rao')&&t.innerText.includes('Sharing screen'))");
    const screenBefore=await stats(b);await new Promise(r=>setTimeout(r,1500));assert.ok((await stats(b)).frames>screenBefore.frames,'Shared screen decodes remotely');
    assert.equal(await a.evaluate("getComputedStyle(document.querySelector('.screen video')).transform"),'none','Screen preview is not mirrored');
    await a.screenshot('webrtc-screen-sharing.png');
    await a.click('Stop sharing');await b.waitFor("[...document.querySelectorAll('app-media-tile')].some(t=>t.innerText.includes('Asha Rao')&&t.innerText.includes('Camera off'))");
    await a.click('Turn camera on');
    // Replace the active microphone using the picker and retain its muted state.
    await a.evaluate("document.querySelector('app-room-devices details').open=true");
    await a.waitFor("document.querySelectorAll('#room-mic option').length>1");
    await a.click('Mute microphone');
    await a.waitFor("!document.querySelector('#room-mic').disabled");
    const oldAudio=await a.evaluate("window.testTracks.filter(t=>t.kind==='audio'&&t.readyState==='live').map(t=>t.id)");
    await a.evaluate("(()=>{const e=document.querySelector('#room-mic');e.value=[...e.options].find(o=>o.value&&o.value!=='default')?.value||e.options[1].value;e.dispatchEvent(new Event('change',{bubbles:true}));})()");
    await a.waitFor(`window.testTracks.some(t=>t.kind==='audio'&&t.readyState==='live'&&!${JSON.stringify(oldAudio)}.includes(t.id))`);
    assert.equal(await a.evaluate("window.testTracks.filter(t=>t.kind==='audio'&&t.readyState==='live').every(t=>!t.enabled)"),true);
    await a.click('Turn microphone on');await a.evaluate("document.querySelector('app-room-devices details').open=false");
    await c.evaluate(`window.testNativePlay=HTMLMediaElement.prototype.play;window.testBlockPlayback=true;HTMLMediaElement.prototype.play=function(){return window.testBlockPlayback?Promise.reject(new DOMException('Autoplay blocked','NotAllowedError')):window.testNativePlay.call(this);}`);
    await c.click('Listen only'); await Promise.all(browsers.map(browser=>browser.waitFor(connected(2))));
    await c.waitFor(`document.body.innerText.includes('Play audio/video')`);
    await c.evaluate(`window.testBlockPlayback=false;document.querySelectorAll('app-media-tile button').forEach(b=>b.click())`);
    await c.waitFor(`!document.body.innerText.includes('Play audio/video')`);
    assert.equal(await c.evaluate('window.testTracks.length'),0,'Listen-only requests no devices');
    await c.waitFor(`Array.from(document.querySelectorAll('video')).filter(v=>!v.muted&&v.videoWidth>0).length===2`);
    await verifyRoutes(browsers,2,'three callers');
    await c.click('Turn microphone on'); await c.click('Turn camera on');
    await a.waitFor(`Array.from(document.querySelectorAll('app-media-tile')).some(t=>t.innerText.includes('Mira Patel')&&t.querySelector('video').videoWidth>0&&t.innerText.includes('Camera on'))`);
    await a.screenshot('webrtc-three-callers-desktop.png');
    assert.equal(await a.evaluate(`(()=>{const controls=document.querySelector('.media-controls').getBoundingClientRect();return controls.top>=0&&controls.bottom<=innerHeight;})()`),true,'Call controls are visible without scrolling past video tiles');
    await a.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await a.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),true);await a.screenshot('webrtc-mobile.png');
    await a.send('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
    await c.click('Disconnect audio/video'); await c.waitFor(cleared); await a.waitFor(connected(1));
    const previousDescription = await b.evaluate(`window.testPeers.find(p=>p.connectionState==='connected').localDescription.sdp`);
    await b.click('Retry connections');
    await b.waitFor(`window.testPeers.some(p=>p.connectionState==='connected'&&p.signalingState==='stable'&&p.localDescription.sdp!==${JSON.stringify(previousDescription)})`);
    await Promise.all([a.waitFor(connected(1)),b.waitFor(connected(1))]);
    await verifyRoutes([a,b],1,'after ICE restart');
    await b.click('Leave room'); await b.waitFor(cleared); await a.waitFor(`document.querySelectorAll('app-media-tile').length===1`);
    await b.click('Join room'); await b.waitFor(`document.body.innerText.includes('2 visits')`);
    assert.equal(await b.evaluate('window.testTracks.some(t=>t.readyState===\'live\')'),false,'Rejoining does not silently reopen devices');
    await b.click('Audio only'); await Promise.all([a.waitFor(connected(1)),b.waitFor(connected(1))]);
    await verifyRoutes([a,b],1,'after rejoin');
    assert.equal(await b.evaluate(`window.testTracks.filter(t=>t.readyState==='live').every(t=>t.kind==='audio')`),true);
    // Host end is a real API transition; remote clients must close media and persist attendance.
    await a.click('End meeting for everyone');await a.click('Confirm end for everyone');
    for(const browser of browsers){await browser.waitFor(`document.body.innerText.includes('The meeting has ended')`);await browser.waitFor(cleared);assert.deepEqual(browser.errors,[]);}
    assert.equal(sql(`SELECT count(*) FROM "MeetingAttendance" WHERE "MeetingOccurrenceId"=${id} AND "LeaveTime" IS NULL`),'0');
    assert.equal(sql(`SELECT count(*) FROM "MeetingAttendanceInterval" i JOIN "MeetingAttendance" a ON a."MeetingAttendanceId"=i."MeetingAttendanceId" WHERE a."MeetingOccurrenceId"=${id}`),'4');
    const persisted=ok(await request('MeetingOccurrence/'+id));assert.equal(persisted.statusName,'Completed');assert.ok(persisted.actualStartDateTime&&persisted.actualEndDateTime);
    const physicalSeries = await createSeries({title:'Physical safety briefing',meetingModeId:12});
    const physical = ok(await request('MeetingOccurrence',{meetingSeriesId:physicalSeries.meetingSeriesId,meetingCode:'PHYSICAL-RTC',occurrenceDate:'2027-10-05',scheduledStartDateTime:'2027-10-05T09:00:00',scheduledEndDateTime:'2027-10-05T10:00:00',meetingStatusId:82,physicalLocation:'Safety training hall'}));
    ok(await request('MeetingParticipant',{meetingOccurrenceId:physical.meetingOccurrenceId,employeeId:603,participantRoleId:92,invitationStatusId:101,isRequired:'Y'}));
    ok(await request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:physical.meetingOccurrenceId}));
    await c.send('Page.navigate',{url:c.appUrl+'meeting-room/'+physical.meetingOccurrenceId});await c.click('Join room');
    await c.waitFor(`document.body.innerText.includes('attendance-only')&&document.body.innerText.includes('Safety training hall')`);
    assert.equal(await c.evaluate(`document.body.innerText.includes('Connect camera & mic')||window.testTracks.length>0`),false);
    await c.click('Leave room');ok(await request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:physical.meetingOccurrenceId}));
    const evidenceFile=browserOptions.useProxy?'.angular/cache/webrtc-proxy-evidence.json':relayTransport?`.angular/cache/webrtc-relay-${relayTransport}-evidence.json`:'.angular/cache/webrtc-evidence.json';
    await writeFile(evidenceFile,JSON.stringify({verifiedAt:new Date().toISOString(),environment:`Three independent headless Chrome profiles, synthetic devices, ${relayTransport?'local TURN relay over '+relayTransport:'local direct ICE'}, disposable PostgreSQL; ${browserOptions.useProxy?'native WebSocket through Angular development proxy, no browser request interception':'browser SignalR long polling'}`,before,after,routeHistory,mutedEnergyDelta:mutedAfter.audioEnergy-mutedBefore.audioEnergy,checks:['bidirectional audio energy and decoded video frames','simultaneous offers','three-client mesh','mute/unmute','camera stop/restart','screen capture and remote decoded frames','screen preview not mirrored','device selection preserves mute','chat safe text and delivery','listen-only upgraded to camera/mic','permission denied','autoplay recovery','ICE restart with changed SDP','leave/rejoin','host end and persisted attendance','physical meeting attendance-only','desktop/mobile',...(relayTransport?['every selected path uses TURN','wrong and expired relay credentials rejected']:[])]},null,2));
    console.log('Verified real bidirectional WebRTC audio/video, three-client mesh, controls, cleanup and persisted meeting end. Evidence: '+evidenceFile);
  } catch(error) {
    for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot(`webrtc-failure-${i}.png`);console.log(`Browser ${i}:`,await browsers[i].evaluate(`JSON.stringify({body:document.body.innerText,iceErrors:window.testIceErrors,peers:window.testPeers.map(p=>({connection:p.connectionState,ice:p.iceConnectionState,gathering:p.iceGatheringState,signaling:p.signalingState,localDescription:p.localDescription?.type,remoteDescription:p.remoteDescription?.type,policy:p.getConfiguration().iceTransportPolicy,servers:p.getConfiguration().iceServers.map(s=>({urls:s.urls,hasUsername:!!s.username,hasCredential:!!s.credential}))}))})`));}catch{}}
    throw error;
  } finally { await Promise.allSettled(browsers.map(b=>b.close())); }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser WebRTC media exchange','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_WEBRTC_TEST:'1'}});
  const [code]=await once(child,'exit');process.exitCode=code??1;
}
