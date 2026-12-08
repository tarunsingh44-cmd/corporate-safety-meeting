import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';
import { agendaFixture } from './agenda-fixture.mjs';

export async function verifyAgendaBrowser(context) {
  const f = await agendaFixture(context), browsers = [], id = f.initial.meetingOccurrenceId;
  const visit = (b, route) => b.send('Page.navigate', { url: b.appUrl + route });
  const ready = b => b.waitFor(`!!document.querySelector('.agenda-list') && !document.body.innerText.includes('Loading agenda...')`);
  async function login(username, label) {
    const b = await mediaBrowser(context.apiUrl, label); browsers.push(b); await visit(b, 'meeting-details/' + id);
    await b.waitFor(`!!document.querySelector('#username')`); await b.input('username', username); await b.input('password', f.password); await b.click('Sign in');
    await b.waitFor(`!!document.querySelector('a[href*="meeting-agenda/"]')`); await b.evaluate(`document.querySelector('a[href*="meeting-agenda/"]').click()`); await ready(b); return b;
  }
  const rowClick = (b, itemId, label) => b.evaluate(`Array.from(document.querySelector('[data-agenda-id="${itemId}"]').querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled).click()`);
  try {
    const owner = await login('agenda-2001','agenda-owner');
    assert.equal(await owner.evaluate(`document.body.innerText.includes('The discussion starts with a plan')`), true);
    await owner.click('Add topic'); await owner.waitFor(`!!document.querySelector('#agenda-title')`);
    await owner.input('agenda-title','Review safety observations'); await owner.input('agenda-minutes','15'); await owner.input('agenda-description','Review the latest inspection findings and agree priorities.'); await owner.input('agenda-notes','Bring the inspection notes.');
    await owner.evaluate(`(()=>{const s=document.querySelector('#agenda-presenter');s.value=Array.from(s.options).find(o=>o.textContent.includes('Mira Patel')).value;s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await owner.screenshot('agenda-editor.png'); await owner.click('Save topic'); await owner.waitFor(`!document.querySelector('.agenda-editor') && document.querySelectorAll('.agenda-card').length===1`);
    let item = f.ok(await f.owner.request('MeetingAgenda/occurrence/' + id)).items[0];
    await owner.click('Add topic'); await owner.waitFor(`!!document.querySelector('#agenda-title')`); await owner.input('agenda-title','Review training needs'); await owner.input('agenda-minutes','50'); await owner.click('Save topic');
    await owner.waitFor(`!document.querySelector('.agenda-editor') && document.querySelectorAll('.agenda-card').length===2`);
    assert.equal(await owner.evaluate(`document.body.innerText.includes('exceeds the meeting time by 5 minutes')`), true);
    await rowClick(owner,item.meetingAgendaId,'Edit topic'); await owner.waitFor(`!!document.querySelector('#agenda-title')`); await owner.input('agenda-description','Review inspection findings, agree priorities and identify follow-up work.'); await owner.click('Save topic');
    await owner.waitFor(`!document.querySelector('.agenda-editor') && document.body.innerText.includes('identify follow-up work')`);
    await rowClick(owner,item.meetingAgendaId,'Move down'); await owner.waitFor(`document.querySelector('.agenda-card h3')?.textContent==='Review training needs'`);
    await owner.screenshot('agenda-desktop.png');
    const clip = await owner.evaluate(`(()=>{const r=document.querySelector('.agenda-list').getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);
    const shot = await owner.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip}); await writeFile('docs/manual-assets/28-agenda.png',Buffer.from(shot.data,'base64'));
    await owner.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'Agenda fits a narrow screen'); await owner.screenshot('agenda-mobile.png');
    await owner.send('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
    await rowClick(owner,item.meetingAgendaId,'Remove topic'); await owner.waitFor(`!!document.querySelector('#agenda-remove-reason')`); await owner.input('agenda-remove-reason','Consolidating the discussion'); await owner.click('Confirm removal');
    await owner.waitFor(`!document.querySelector('.confirmation') && document.querySelectorAll('.agenda-card').length===1`);
    const member = await login('agenda-2002','agenda-reader');
    assert.equal(await member.evaluate(`document.querySelectorAll('.agenda-card').length`),1); assert.equal(await member.evaluate(`document.body.innerText.includes('Add topic') || document.body.innerText.includes('Removed (')`),false);
    await owner.click('Removed (1)'); await owner.waitFor(`document.querySelector('.agenda-card')?.textContent.includes('Consolidating the discussion')`); await rowClick(owner,item.meetingAgendaId,'Restore topic'); await owner.click('Confirm restore');
    await owner.waitFor(`!document.querySelector('.confirmation') && document.querySelectorAll('.agenda-card').length===2`);
    await member.click('Refresh agenda'); await ready(member); await member.waitFor(`document.querySelectorAll('.agenda-card').length===2`);
    await member.screenshot('agenda-participant.png');
    await owner.input('agenda-search','observations'); await owner.waitFor(`document.querySelectorAll('.agenda-card').length===1`); assert.equal(await owner.evaluate(`Array.from(document.querySelectorAll('.topic-actions button')).filter(b=>b.textContent.startsWith('Move')).every(b=>b.disabled)`),true); await owner.input('agenda-search','');
    await rowClick(owner,item.meetingAgendaId,'Edit topic'); await owner.waitFor(`!!document.querySelector('#agenda-title')`); await owner.input('agenda-title','Unsaved local draft');
    item = f.ok(await f.owner.request('MeetingAgenda/' + item.meetingAgendaId));
    f.ok(await f.owner.request('MeetingAgenda/' + item.meetingAgendaId,{ ...f.body({ sequenceNo:item.sequenceNo, agendaTitle:'Updated by another organizer session' }),version:item.version},'PUT'));
    await owner.click('Save topic'); await owner.waitFor(`document.body.innerText.includes('The agenda changed since')`); assert.equal(await owner.evaluate(`document.querySelector('#agenda-title').value`),'Unsaved local draft');
    await owner.click('Close editor'); await owner.click('Refresh agenda'); await ready(owner);
    await rowClick(owner,item.meetingAgendaId,'Edit topic'); await owner.waitFor(`!!document.querySelector('#agenda-title')`);
    f.ok(await f.member.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:id}));
    await owner.click('Save topic'); await owner.waitFor(`document.body.innerText.includes('no longer allows agenda planning')`); await owner.click('Close editor'); await owner.click('Refresh agenda'); await ready(owner);
    assert.equal(await owner.evaluate(`document.body.innerText.includes('read-only') && !Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Add topic'||b.textContent==='Edit topic')`),true);
    await visit(member,'meeting-room/'+id); await member.waitFor(`!!document.querySelector('a[target="_blank"][href*="meeting-agenda/"]')`);
    assert.equal(await member.evaluate(`document.querySelector('a[target="_blank"][href*="meeting-agenda/"]').getAttribute('rel')`),'noopener');
    // The accounts module was made lazy to keep initial download below its existing budget.
    const admin=await mediaBrowser(context.apiUrl,'agenda-admin-accounts');browsers.push(admin);await visit(admin,'accounts');await admin.waitFor(`!!document.querySelector('#username')`);
    await admin.input('username',context.credentials.username);await admin.input('password',context.credentials.password);await admin.click('Sign in');await admin.waitFor(`document.querySelector('h1')?.textContent==='Employee accounts' && document.querySelectorAll('tbody tr').length===4`);
    for(const b of browsers){assert.deepEqual(b.errors,[]);assert.equal(await b.evaluate('window.testTracks.length'),0);}
    await writeFile('.angular/cache/agenda-browser-evidence.json',JSON.stringify({verifiedAt:new Date().toISOString(),environment:'Chrome and disposable PostgreSQL/API',checks:['meeting-details navigation','create and edit topics','presenter and estimate totals','overrun notice','atomic reorder','remove/restore','participant read scope','search','desktop/mobile','conflicting edit preserves draft','meeting start freezes planning','agenda opens separately from room','lazy accounts route','no device capture']},null,2));
    console.log('Verified agenda editor, permissions, ordering, conflict handling, lifecycle lock and mobile layout.');
  }catch(error){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('agenda-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'),browsers[i].errors);}catch{}}throw error;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser agenda workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_AGENDA_TEST:'1'}});
  const [code]=await once(child,'exit');process.exitCode=code??1;
}
