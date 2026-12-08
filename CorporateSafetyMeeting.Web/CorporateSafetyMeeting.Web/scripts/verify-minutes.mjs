import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';
import { minutesFixture } from './minutes-fixture.mjs';

export async function verifyMinutesBrowser(context) {
  const f = await minutesFixture(context), browsers = [], id = f.initial.meetingOccurrenceId;
  const visit = (b,route) => b.send('Page.navigate',{ url:b.appUrl+route });
  const ready = b => b.waitFor(`!!document.querySelector('.workflow-note') && !document.body.innerText.includes('Loading minutes...')`);
  async function login(username,label,password=f.password) {
    const b=await mediaBrowser(context.apiUrl,label); browsers.push(b); await visit(b,'meeting-details/'+id);
    await b.waitFor(`!!document.querySelector('#username')`); await b.input('username',username); await b.input('password',password); await b.click('Sign in');
    await b.waitFor(`!!document.querySelector('a[href*="meeting-minutes/"]')`); await b.evaluate(`document.querySelector('a[href*="meeting-minutes/"]').click()`); await ready(b); return b;
  }
  const current=async()=>f.ok(await f.owner.request('MeetingMinutes/occurrence/'+id)).minutes;
  async function approve(b) {
    await b.click('Approve and finalize'); await b.waitFor(`!!document.querySelector('#minutes-reviewed')`);
    assert.equal(await b.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Confirm finalization').disabled`),true);
    await b.evaluate(`document.querySelector('#minutes-reviewed').click()`); await b.click('Confirm finalization');
    await b.waitFor(`!document.querySelector('.confirmation') && document.querySelector('#minutes-record-title')?.textContent==='Finalized minutes'`);
  }
  try {
    const owner=await login('minutes-3001','minutes-owner');
    await owner.click('Create draft'); await owner.waitFor(`!!document.querySelector('#minutes-summary')`);
    for(const key of ['summary','discussion','decision','conclusion']) await owner.input('minutes-'+key,f.body()[key]);
    await owner.screenshot('minutes-editor.png'); await owner.click('Save draft'); await owner.waitFor(`!document.querySelector('.minutes-editor') && !!document.querySelector('.minutes-document')`);
    assert.equal(await owner.evaluate(`document.body.innerText.includes('Approve and finalize')`),false,'Active meeting cannot be finalized');
    const member=await login('minutes-3002','minutes-reader');
    assert.equal(await member.evaluate(`!!document.querySelector('.minutes-document') || document.body.innerText.includes('Create draft') || document.body.innerText.includes('View revision history')`),false);
    assert.equal(await member.evaluate(`document.body.innerText.includes('Minutes are not published yet')`),true);
    await owner.click('Edit draft'); await owner.waitFor(`!!document.querySelector('#minutes-summary')`); await owner.input('minutes-summary','Reviewed inspection findings and agreed training priorities.'); await owner.click('Save draft');
    await owner.waitFor(`!document.querySelector('.minutes-editor') && document.querySelector('.revision-badge')?.textContent==='Revision 2'`);
    await owner.click('View revision history'); await owner.waitFor(`!!document.querySelector('button[aria-label="View saved revision 1"]')`);
    await owner.evaluate(`document.querySelector('button[aria-label="View saved revision 1"]').click()`); await owner.waitFor(`document.querySelector('.revision-view')?.textContent.includes('Reviewed the inspection findings.')`);
    await owner.click('Close revision');
    await owner.click('Edit draft'); await owner.waitFor(`!!document.querySelector('#minutes-summary')`); await owner.input('minutes-summary','Unsaved local revision');
    let m=await current(); f.ok(await f.owner.request('MeetingMinutes/'+m.meetingMinutesId,{...f.body(),summary:'Reviewed inspection findings and agreed training priorities.',version:m.version},'PUT'));
    await owner.click('Save draft'); await owner.waitFor(`document.body.innerText.includes('Copy any unsaved text')`); assert.equal(await owner.evaluate(`document.querySelector('#minutes-summary').value`),'Unsaved local revision');
    await owner.click('Close editor'); await owner.click('Refresh minutes'); await ready(owner);
    // Notes links leave an ongoing call open in its existing tab.
    await visit(member,'meeting-room/'+id); await member.waitFor(`!!document.querySelector('a[target="_blank"][href*="meeting-minutes/"]')`);
    assert.equal(await member.evaluate(`document.querySelector('a[target="_blank"][href*="meeting-minutes/"]').getAttribute('rel')`),'noopener');
    f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:id}));
    await owner.click('Refresh minutes'); await ready(owner); await approve(owner);
    await visit(member,'meeting-minutes/'+id); await ready(member); await member.waitFor(`document.querySelector('#minutes-record-title')?.textContent==='Finalized minutes'`);
    assert.equal(await member.evaluate(`document.body.innerText.includes('Edit draft') || document.body.innerText.includes('View revision history')`),false);
    await member.screenshot('minutes-participant.png');
    const admin=await login(context.credentials.username,'minutes-admin',context.credentials.password);
    await admin.click('Reopen for revision'); await admin.waitFor(`!!document.querySelector('#minutes-reopen-reason')`); await admin.input('minutes-reopen-reason','Clarify who will arrange the refresher briefing.'); await admin.click('Confirm reopening');
    await admin.waitFor(`!document.querySelector('.confirmation') && document.querySelector('#minutes-record-title')?.textContent==='Draft minutes'`);
    await member.click('Refresh minutes'); await ready(member); assert.equal(await member.evaluate(`!!document.querySelector('.minutes-document')`),false);
    await owner.click('Refresh minutes'); await ready(owner); await owner.click('Edit draft'); await owner.waitFor(`!!document.querySelector('#minutes-decision')`);
    await owner.input('minutes-decision','Asha will arrange a refresher briefing before the next shift.'); await owner.click('Save draft'); await owner.waitFor(`!document.querySelector('.minutes-editor') && document.querySelector('.minutes-document')?.textContent.includes('Asha will arrange')`);
    await approve(owner); await member.click('Refresh minutes'); await ready(member); assert.equal(await member.evaluate(`document.querySelector('.minutes-document')?.textContent.includes('Asha will arrange')`),true);
    await admin.click('Refresh minutes'); await ready(admin); await admin.click('View revision history'); await admin.waitFor(`!!document.querySelector('button[aria-label="View saved revision 5"]')`);
    await admin.evaluate(`document.querySelector('button[aria-label="View saved revision 5"]').click()`); await admin.waitFor(`!!document.querySelector('.previous-state')`);
    assert.equal(await admin.evaluate(`document.querySelector('.previous-state').textContent.includes('Finalized') && document.querySelector('.revision-view').textContent.includes('Clarify who will arrange')`),true);
    await admin.screenshot('minutes-history.png'); await owner.screenshot('minutes-desktop.png');
    const clip=await owner.evaluate(`(()=>{const r=document.querySelector('.minutes-document').getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);
    const shot=await owner.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip}); await writeFile('docs/manual-assets/29-minutes.png',Buffer.from(shot.data,'base64'));
    await owner.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'Minutes document fits a narrow screen'); await owner.screenshot('minutes-mobile.png');
    await admin.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await admin.evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'Revision history fits a narrow screen');
    for(const b of browsers){assert.deepEqual(b.errors,[]);assert.equal(await b.evaluate('window.testTracks.length'),0);}
    await writeFile('.angular/cache/minutes-browser-evidence.json',JSON.stringify({verifiedAt:new Date().toISOString(),environment:'Chrome and disposable PostgreSQL/API',checks:['meeting-details navigation','create/edit private drafts','attendee draft privacy','revision snapshots','conflict retains unsaved text','active meeting cannot finalize','notes link preserves room tab','completion before explicit approval','published attendee view','admin reasoned reopening hides draft','owner corrects and reapproves','previous approval retained','desktop/mobile document and history','no device capture']},null,2));
    console.log('Verified minutes draft, approval, reopening, history, attendee privacy and mobile layout.');
  }catch(error){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('minutes-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'),browsers[i].errors);}catch{}}throw error;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser minutes workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_MINUTES_TEST:'1'}});
  const [code]=await once(child,'exit');process.exitCode=code??1;
}
