import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mediaBrowser} from './media-browser.mjs';
import {agendaFixture} from './agenda-fixture.mjs';

export async function verifyAgendaProgress(context){
  const f=await agendaFixture(context,7000),browsers=[],id=f.initial.meetingOccurrenceId;
  context.sql(`INSERT INTO "AgendaStatusMaster" ("AgendaStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (154,'In Progress','N'),(155,'Skipped','N'),(156,'Deferred','N') ON CONFLICT DO NOTHING;`);
  const first=f.ok(await f.owner.request('MeetingAgenda',f.body())),second=f.ok(await f.owner.request('MeetingAgenda',f.body({sequenceNo:2,agendaTitle:'Agree training priorities',remarks:'Review refresher needs.'})));
  f.ok(await f.owner.request('MeetingParticipant',{meetingOccurrenceId:id,employeeId:7003,participantRoleId:92,invitationStatusId:101,isRequired:'Y'}));f.ok(await f.member.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:id}));
  const visit=(b,r)=>b.send('Page.navigate',{url:b.appUrl+r});
  const ready=b=>b.waitFor(`!!document.querySelector('.agenda-list')&&!document.body.innerText.includes('Loading agenda...')`);
  const selector=item=>'[data-agenda-id="'+item.meetingAgendaId+'"]';
  const state=(b,item,name)=>b.waitFor(`document.querySelector(${JSON.stringify(selector(item)+' .status-badge')})?.textContent===${JSON.stringify(name)}`);
  const rowClick=async(b,item,label)=>{await b.waitFor(`Array.from(document.querySelector(${JSON.stringify(selector(item))})?.querySelectorAll('button')??[]).some(e=>e.textContent.trim()===${JSON.stringify(label)}&&!e.disabled)`);await b.evaluate(`Array.from(document.querySelector(${JSON.stringify(selector(item))}).querySelectorAll('button')).find(e=>e.textContent.trim()===${JSON.stringify(label)}).click()`);};
  async function login(name){const b=await mediaBrowser(context.apiUrl,name);browsers.push(b);await visit(b,'meeting-agenda/'+id);await b.waitFor(`!!document.querySelector('#username')`);await b.input('username',name);await b.input('password',f.password);await b.click('Sign in');await ready(b);return b;}
  async function change(b,item,label,note,expected){await rowClick(b,item,label);await b.waitFor(`!!document.querySelector('#agenda-progress-note')`);if(note)await b.input('agenda-progress-note',note);await b.click('Confirm progress');await b.waitFor(`!document.querySelector('.progress-confirmation')`);await state(b,item,expected);}
  try{
    const host=await login('agenda-7002'),reader=await login('agenda-7003');
    assert.equal(await host.evaluate(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Edit topic'||b.textContent==='Add topic')`),false);
    assert.equal(await reader.evaluate(`!!document.querySelector('.discussion-actions button:not(:last-child)')`),false);
    await change(host,first,'Start topic','Discuss the inspection findings.','In Progress');
    assert.equal(await host.evaluate(`Array.from(document.querySelector(${JSON.stringify(selector(second))}).querySelectorAll('button')).some(b=>b.textContent==='Start topic')`),false);
    await change(host,first,'Complete topic','Agreed the next inspection priorities.','Completed');
    await rowClick(host,second,'Defer topic');await host.waitFor(`!!document.querySelector('#agenda-progress-note')`);assert.equal(await host.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Confirm progress').disabled`),true);await host.input('agenda-progress-note','Waiting for training records.');await host.click('Confirm progress');await state(host,second,'Deferred');
    await reader.click('Refresh agenda');await ready(reader);await rowClick(reader,second,'Discussion history');await reader.waitFor(`document.querySelector('.discussion-history')?.innerText.includes('Waiting for training records.')`);assert.equal(await reader.evaluate(`document.querySelector('.discussion-history').textContent.includes('Mira Patel')`),true);
    // Hold a correction open while another authorized session wins the version race.
    await rowClick(host,second,'Reopen topic');await host.waitFor(`!!document.querySelector('#agenda-progress-note')`);await host.input('agenda-progress-note','Keep my correction note.');
    const current=f.ok(await f.owner.request('MeetingAgenda/'+second.meetingAgendaId));f.ok(await f.owner.request('MeetingAgenda/'+second.meetingAgendaId+'/progress',{version:current.version,action:'reopen',note:'Records are now available.'}));
    await host.click('Confirm progress');await host.waitFor(`document.body.innerText.includes('The agenda changed since')`);assert.equal(await host.evaluate(`document.querySelector('#agenda-progress-note').value`),'Keep my correction note.');await host.click('Keep current status');await host.click('Refresh agenda');await ready(host);
    await change(host,second,'Start topic',null,'In Progress');assert.equal(await host.evaluate(`document.querySelector('.discussion-summary').textContent.includes('1 / 2 completed')`),true);
    await host.screenshot('agenda-progress-desktop.png');
    const clip=await host.evaluate(`(()=>{const r=document.querySelector('.agenda-list').getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);const shot=await host.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});await writeFile('docs/manual-assets/34-agenda-progress.png',Buffer.from(shot.data,'base64'));
    await host.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await host.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);await host.screenshot('agenda-progress-mobile.png');
    await change(host,second,'Skip topic','Covered in the follow-up briefing.','Skipped');await rowClick(host,second,'Discussion history');await host.waitFor(`document.querySelectorAll('.discussion-history li').length===4`);
    await change(host,second,'Reopen topic','One point still needs discussion.','Pending');await change(host,second,'Start topic',null,'In Progress');
    // The room keeps its separate-tab agenda link; progress never requests media.
    await visit(reader,'meeting-room/'+id);await reader.waitFor(`!!document.querySelector('a[target="_blank"][href*="meeting-agenda/"]')`);assert.equal(await reader.evaluate(`document.querySelector('a[target="_blank"][href*="meeting-agenda/"]').getAttribute('rel')`),'noopener');
    f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:id}));await host.click('Refresh agenda');await ready(host);await state(host,second,'In Progress');assert.equal(await host.evaluate(`document.querySelector('.discussion-summary').textContent.includes('Left in progress')`),true);assert.equal(await host.evaluate(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Complete topic'||b.textContent==='Reopen topic')`),false);
    for(const b of browsers){assert.deepEqual(b.errors,[]);assert.equal(await b.evaluate('window.testTracks.length'),0);}
    await writeFile('.angular/cache/agenda-progress-browser-evidence.json',JSON.stringify({verifiedAt:new Date().toISOString(),checks:['Host progress without planning rights','ordinary attendee reads shared history','single In Progress topic','complete/skip/defer/reopen','required shared reasons','stale correction keeps note','completion totals','mobile layout','room link opens a separate tab','End preserves unfinished topics','no media capture']},null,2));
    console.log('Verified discussion controls, permissions, history, conflicts, mobile layout and End behavior.');
  }catch(e){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('agenda-progress-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'));}catch{}}throw e;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const child=spawn(process.execPath,['--test','--test-name-pattern=browser agenda progress workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_AGENDA_PROGRESS_TEST:'1'}});const[code]=await once(child,'exit');process.exitCode=code??1;}
