import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';
import { actionsFixture } from './actions-fixture.mjs';

export async function verifyActionsBrowser(context) {
  const f=await actionsFixture(context),browsers=[],id=f.initial.meetingOccurrenceId;
  const visit=(b,r)=>b.send('Page.navigate',{url:b.appUrl+r});
  const ready=b=>b.waitFor(`!!document.querySelector('.action-list') && !document.body.innerText.includes('Loading action items...')`);
  const row=(itemId)=>`document.querySelector('[data-action-id="${itemId}"]')`;
  const rowClick=(b,itemId,label)=>b.evaluate(`Array.from(${row(itemId)}.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled).click()`);
  const select=(b,id,text)=>b.evaluate(`(()=>{const s=document.getElementById(${JSON.stringify(id)});s.value=Array.from(s.options).find(o=>o.textContent.includes(${JSON.stringify(text)})).value;s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  async function login(username,label) {
    const b=await mediaBrowser(context.apiUrl,label);browsers.push(b);await visit(b,'meeting-details/'+id);await b.waitFor(`!!document.querySelector('#username')`);
    await b.input('username',username);await b.input('password',f.password);await b.click('Sign in');await b.waitFor(`!!document.querySelector('a[href*="meeting-actions/"]')`);
    await b.evaluate(`document.querySelector('a[href*="meeting-actions/"]').click()`);await ready(b);return b;
  }
  const load=async()=>f.ok(await f.owner.request('MeetingActionItem/occurrence/'+id));
  async function assign(b,description,name,date) {
    await b.click('Assign action');await b.waitFor(`!!document.querySelector('#action-description')`);await b.input('action-description',description);
    await select(b,'action-owner',name);await b.input('action-due',date);await select(b,'action-priority','High');await select(b,'action-agenda','Review training');
    await b.click('Save action');await b.waitFor(`!document.querySelector('.action-editor') && !!document.querySelector('.action-card')`);
  }
  async function change(b,itemId,label,action,note,status) {
    await rowClick(b,itemId,label);await b.waitFor(`!!document.querySelector('#action-note')`);
    if(action!=='start')assert.equal(await b.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Confirm ${action}').disabled`),true);
    await b.input('action-note',note);await b.click('Confirm '+action);
    await b.waitFor(`!document.querySelector('.confirmation') && ${row(itemId)}?.querySelector('.status-badge')?.textContent===${JSON.stringify(status)}`);
  }
  try {
    const owner=await login('actions-4001','actions-owner');
    const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10),later=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
    await assign(owner,'Arrange a refresher briefing for the next shift.','Mira Patel',yesterday);
    await assign(owner,'Inspect emergency exits and confirm clear access.','Daniel Lee',later);
    let p=await load();const first=p.items.find(v=>v.item.assignedToEmployeeId===4002).item,second=p.items.find(v=>v.item.assignedToEmployeeId===4003).item;
    await owner.waitFor(`document.querySelectorAll('.action-card').length===2`);assert.equal(await owner.evaluate(`${row(first.meetingActionItemId)}.querySelector('.overdue-badge').textContent`),'Overdue');
    await owner.screenshot('actions-desktop.png');
    const clip=await owner.evaluate(`(()=>{const r=document.querySelector('.action-list').getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);
    const shot=await owner.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});await writeFile('docs/manual-assets/30-actions.png',Buffer.from(shot.data,'base64'));
    await owner.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);await owner.screenshot('actions-mobile.png');
    await owner.send('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
    await rowClick(owner,first.meetingActionItemId,'Edit action');await owner.waitFor(`!!document.querySelector('#action-description')`);await owner.input('action-description','Unsaved local description');
    f.ok(await f.owner.request('MeetingActionItem/'+first.meetingActionItemId,{...f.body(),targetDate:yesterday,version:first.version},'PUT'));
    await owner.click('Save action');await owner.waitFor(`document.body.innerText.includes('Copy any unsaved text')`);assert.equal(await owner.evaluate(`document.querySelector('#action-description').value`),'Unsaved local description');
    await owner.click('Close editor');await owner.click('Refresh actions');await ready(owner);
    const member=await login('actions-4002','actions-assignee'),reader=await login('actions-4003','actions-reader');
    assert.equal(await member.evaluate(`document.body.innerText.includes('Assign action') || document.body.innerText.includes('Edit action') || document.body.innerText.includes('View history')`),false);
    assert.equal(await reader.evaluate(`${row(first.meetingActionItemId)}.querySelectorAll('button').length`),0);
    await select(member,'action-filter','Assigned to me');await member.waitFor(`document.querySelectorAll('.action-card').length===1`);
    await change(member,first.meetingActionItemId,'Start work','start','','In Progress');
    await member.input('action-search','nobody-matches');await member.waitFor(`document.body.innerText.includes('No matching actions')`);await member.input('action-search','');
    await visit(member,'meeting-room/'+id);await member.waitFor(`!!document.querySelector('a[target="_blank"][href*="meeting-actions/"]')`);assert.equal(await member.evaluate(`document.querySelector('a[href*="meeting-actions/"]').getAttribute('rel')`),'noopener');
    f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:id}));
    await visit(member,'meeting-actions/'+id);await ready(member);await change(member,first.meetingActionItemId,'Complete action','complete','Briefing delivered to the full shift.','Completed');
    await owner.click('Refresh actions');await ready(owner);await change(owner,first.meetingActionItemId,'Reopen action','reopen','Include the next shift in a second briefing.','Open');
    await rowClick(owner,first.meetingActionItemId,'View history');await owner.waitFor(`document.querySelector('.action-history')?.textContent.includes('Include the next shift')`);
    await owner.evaluate(`document.querySelector('.action-history summary').click()`);assert.equal(await owner.evaluate(`document.querySelector('.action-history .snapshot-grid').textContent.includes('Completed')`),true);await owner.screenshot('actions-history.png');
    await owner.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);await owner.send('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
    await member.click('Refresh actions');await ready(member);await change(member,first.meetingActionItemId,'Complete action','complete','Both shifts have now attended the briefing.','Completed');
    await change(owner,second.meetingActionItemId,'Cancel action','cancel','Already covered by the facility inspection team.','Cancelled');
    await reader.click('Refresh actions');await ready(reader);assert.equal(await reader.evaluate(`${row(second.meetingActionItemId)}.querySelectorAll('button').length`),0);
    for(const b of browsers){assert.deepEqual(b.errors,[]);assert.equal(await b.evaluate('window.testTracks.length'),0);}
    await writeFile('.angular/cache/actions-browser-evidence.json',JSON.stringify({verifiedAt:new Date().toISOString(),environment:'Chrome with disposable PostgreSQL/API',checks:['meeting-details navigation','owner/priority/topic selection','due dates and computed overdue','stale edit preserves text','attendee read-only controls','assigned-to-me and search filters','assignee start and completion','follow-up after End','manager reopen and cancellation reasons','before/after history','desktop/mobile cards and history','room action link opens separately','no media capture']},null,2));
    console.log('Verified action assignments, assignee progress, completion, correction, history and mobile layout.');
  }catch(e){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('actions-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'),browsers[i].errors);}catch{}}throw e;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser action items workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_ACTIONS_TEST:'1'}});
  const [code]=await once(child,'exit');process.exitCode=code??1;
}
