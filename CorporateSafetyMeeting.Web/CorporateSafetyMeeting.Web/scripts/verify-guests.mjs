import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {once} from 'node:events';import {createServer} from 'node:net';import {resolve} from 'node:path';import {fileURLToPath} from 'node:url';
import {mediaBrowser} from './media-browser.mjs';import {meetingReportFixture} from './meeting-report-fixture.mjs';import {verifyWebRtcProxy} from './verify-webrtc-proxy.mjs';
export async function verifyGuests(context){
 return verifyWebRtcProxy(context,async c=>{
  const f=await meetingReportFixture(c,9100);const browsers=[];
  c.sql(`UPDATE "MeetingSeries" SET "Title"='Safety induction with an external specialist' WHERE "MeetingSeriesId"=(SELECT "MeetingSeriesId" FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId"=${f.id})`);
  const open=async name=>{const b=await mediaBrowser(c.apiUrl,name,{...c.browserOptions,captureScreen:true});browsers.push(b);return b;};
  const login=async(b,user,path)=>{await b.send('Page.navigate',{url:b.appUrl+path});await b.waitFor("!!document.querySelector('#username')");await b.input('username',user);await b.input('password',f.password);await b.click('Sign in');};
  try{
   const admin=await open('guest-organizer');await login(admin,'report-9101','meeting-guests/'+f.id);await admin.waitFor("!!document.querySelector('#guest-name')");
   await admin.input('guest-name','Sam External');await admin.input('guest-email','sam@example.invalid');await admin.input('guest-hours','24');await admin.click('Create guest invitation');
   await admin.waitFor("!!document.querySelector('#guest-link')?.value");const link=await admin.evaluate("document.querySelector('#guest-link').value");assert.match(link,/#\w{64}$/);
   await admin.click('Hide link');await admin.screenshot('external-guests-desktop.png');await admin.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
   assert.equal(await admin.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);await admin.screenshot('external-guests-mobile.png');
   // Local email preview contains the guest link but makes no claim that it was delivered externally.
   const delivery=await open('guest-email');await login(delivery,'report-9101','meeting-email/'+f.id);
   for(let i=0;i<20;i++){await delivery.waitFor("!!document.querySelector('.delivery-list')");if(await delivery.evaluate("document.body.innerText.includes('Captured locally')"))break;await new Promise(r=>setTimeout(r,500));await delivery.click('Refresh deliveries');}
   await delivery.waitFor("document.body.innerText.includes('Captured locally')");await delivery.click('View message');await delivery.waitFor("document.querySelector('pre')?.innerText.includes('single-use guest link')");
   assert.equal(await delivery.evaluate('document.querySelector("pre").innerText.includes('+JSON.stringify(link)+')'),true);
   await delivery.screenshot('email-delivery-local.png');await delivery.close();
   const guest=await open('external-guest');await guest.send('Page.navigate',{url:guest.appUrl+'guest'+new URL(link).hash});
   await guest.waitFor("document.body.innerText.includes('Open my invitation')");assert.equal(await guest.evaluate('location.hash'),'');
   assert.equal(await guest.evaluate("!!document.querySelector('#username')"),false);await guest.click('Open my invitation');await guest.waitFor("document.body.innerText.includes('Welcome, Sam External')");
   assert.equal(await guest.evaluate("document.body.innerText.includes('Your attendance has been saved')"),false,'Opening an invitation does not claim a room visit');
   await guest.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await guest.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);await guest.screenshot('guest-lobby-mobile.png');await guest.send('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
   await guest.click('Join room');await guest.waitFor("document.body.innerText.includes('Connect camera & mic')");
   assert.equal(await guest.evaluate('window.testTracks.length'),0);assert.equal(await guest.evaluate("!!document.querySelector('.sidebar')"),false);
   assert.equal(await guest.evaluate("Array.from(document.querySelectorAll('button')).some(b=>b.innerText==='End meeting')"),false);
   assert.equal(await guest.evaluate('window.testSockets.filter(s=>s.readyState===WebSocket.OPEN).length'),1);
   const employee=await open('guest-host');await login(employee,'report-9102','meeting-room/'+f.id);await employee.click('Join room');
   await employee.waitFor("document.body.innerText.includes('Sam External (Guest)')");
   await Promise.all([employee.click('Connect camera & mic'),guest.click('Connect camera & mic')]);
   for(const b of [guest,employee])await b.waitFor("window.testPeers.some(p=>p.connectionState==='connected') && Array.from(document.querySelectorAll('video')).some(v=>!v.muted&&v.videoWidth>0&&v.readyState>=2)");
   const stats=b=>b.evaluate("(async()=>{let a=0,f=0;for(const pc of window.testPeers){for(const s of (await pc.getStats()).values())if(s.type==='inbound-rtp'){a+=s.totalAudioEnergy||0;f+=s.framesDecoded||0;}}return {a,f};})()");
   const before=await Promise.all([stats(guest),stats(employee)]);await new Promise(r=>setTimeout(r,1500));const after=await Promise.all([stats(guest),stats(employee)]);
   for(let i=0;i<2;i++){assert.ok(after[i].a>before[i].a,'Real remote audio energy');assert.ok(after[i].f>before[i].f,'Remote video decoded');}
   await guest.input('chat-message','Hello from a guest <img src=x onerror=alert(1)>');await guest.click('Send message');await employee.waitFor("document.querySelector('app-room-chat')?.innerText.includes('Hello from a guest')");
   assert.equal(await employee.evaluate("!!document.querySelector('app-room-chat img')"),false);
   await employee.input('chat-message','Welcome, Sam');await employee.click('Send message');await guest.waitFor("document.querySelector('app-room-chat')?.innerText.includes('Welcome, Sam')");
   await guest.send('Runtime.evaluate',{expression:"Array.from(document.querySelectorAll('button')).find(b=>b.innerText==='Share screen').click()",userGesture:true});
   await employee.waitFor("document.querySelector('app-media-tile.presenting video')?.videoWidth>0");await guest.screenshot('guest-live-call.png');
   await guest.click('Stop sharing');await guest.click('Leave room');await guest.waitFor("document.body.innerText.includes('Ready to join?')");
   await guest.click('Join room');await guest.waitFor("document.body.innerText.includes('Connect camera & mic')");await guest.click('Audio only');
   await admin.click('Replace link');await admin.click('Confirm replacement');await admin.waitFor("!!document.querySelector('#guest-link')?.value && document.querySelector('#guest-link').value!=="+JSON.stringify(link));
   const replacement=await admin.evaluate("document.querySelector('#guest-link').value");assert.ok(replacement&&replacement!==link);
   await guest.waitFor("window.testTracks.every(t=>t.readyState==='ended') && window.testPeers.every(p=>p.connectionState==='closed')");
   await guest.send('Page.navigate',{url:guest.appUrl+'guest'+new URL(replacement).hash});await guest.click('Open my invitation');await guest.click('Join room');await guest.waitFor("document.body.innerText.includes('Connect camera & mic')");
   await admin.click('Revoke access');await admin.click('Confirm revoke');await guest.waitFor("!document.querySelector('app-room-chat')");
   await admin.waitFor("document.querySelector('.guest-card')?.innerText.includes('Revoked')");assert.equal(await admin.evaluate("document.querySelector('.guest-card').innerText.includes('3 visits')"),true);
   const reused=await open('used-link');await reused.send('Page.navigate',{url:reused.appUrl+'guest'+new URL(link).hash});await reused.click('Open my invitation');await reused.waitFor("document.querySelector('[role=alert]')?.innerText.includes('invalid')");
   for(const b of browsers)assert.deepEqual(b.errors,[]);
   console.log('Guest management, local email preview, single-use links, native WebSocket guest/employee audio-video-chat-screen sharing, revocation, visits and mobile layout verified.');
  }finally{await Promise.allSettled(browsers.map(b=>b.close()));}
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));
 const c=spawn(process.execPath,['--test','--test-name-pattern=browser guest workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_GUEST_BROWSER:'1',CSM_EMAIL_TEST:'1',CSM_PROXY_TEST:'1',CSM_PROXY_ORIGIN:'http://localhost:'+port}});const[code]=await once(c,'exit');process.exitCode=code??1;
}
