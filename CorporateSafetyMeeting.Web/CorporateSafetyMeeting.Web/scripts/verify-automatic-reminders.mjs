import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {mediaBrowser} from './media-browser.mjs';
import {invitationsFixture} from './invitations-fixture.mjs';

export async function verifyAutomaticReminders(context){
  const f=await invitationsFixture(context,6000),browsers=[],m=f.initial;
  const publication=f.ok(await f.publish());
  const path='invitations/occurrence/'+m.meetingOccurrenceId;
  const visit=(b,r)=>b.send('Page.navigate',{url:b.appUrl+r});
  async function login(name,route){const b=await mediaBrowser(context.apiUrl,name);browsers.push(b);await visit(b,route);await b.waitFor(`!!document.querySelector('#username')`);await b.input('username',name);await b.input('password',f.password);await b.click('Sign in');return b;}
  const ready=b=>b.waitFor(`!!document.querySelector('.automatic-reminders') && !document.body.innerText.includes('Loading invitations...')`);
  const check=b=>b.evaluate(`document.querySelector('#automatic-reviewed').click()`);
  const state=(b,s)=>b.waitFor(`document.querySelector('.reminder-table')?.innerText.includes(${JSON.stringify(s)})`);
  try{
    const owner=await login('invites-6001','meeting-invitations/'+m.meetingOccurrenceId);await ready(owner);
    assert.equal(await owner.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Schedule automatic reminder').disabled`),true);
    await owner.input('reminder-minutes','60');assert.equal(await owner.evaluate(`document.querySelector('.reminder-due').textContent.includes(new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date('2028-02-01T02:30:00Z')))`),true);
    await check(owner);await owner.click('Schedule automatic reminder');await state(owner,'Scheduled');
    await owner.input('reminder-minutes','15');assert.equal(await owner.evaluate(`document.querySelector('#automatic-reviewed').checked`),false);await check(owner);await owner.click('Update automatic reminder');await owner.waitFor(`document.querySelector('.reminder-table')?.innerText.includes('03:15:00 UTC')`);
    await owner.click('Cancel automatic reminder');await owner.click('Keep reminder');await state(owner,'Scheduled');
    await owner.click('Cancel automatic reminder');await owner.click('Confirm cancel reminder');await state(owner,'Cancelled');
    await check(owner);await owner.click('Schedule automatic reminder');await state(owner,'Scheduled');
    const current=f.ok(await f.owner.request(path)).automaticReminders[0];
    f.ok(await f.owner.request(path+'/automatic-reminders',{invitationId:publication.invitationId,minutesBefore:60,version:current.version}));
    await check(owner);await owner.click('Update automatic reminder');await owner.waitFor(`document.body.innerText.includes('Refresh invitations before changing the reminder again.')`);
    await owner.click('Refresh invitations');await ready(owner);await state(owner,'Scheduled');
    await owner.screenshot('automatic-reminders-desktop.png');
    const clip=await owner.evaluate(`(()=>{const r=document.querySelector('.automatic-reminders').getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);
    const shot=await owner.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});await writeFile('docs/manual-assets/33-automatic-reminders.png',Buffer.from(shot.data,'base64'));
    await owner.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);await owner.screenshot('automatic-reminders-mobile.png');
    context.sql(`UPDATE "MeetingAutomaticReminder" SET "DueOn"=timezone('UTC',clock_timestamp())-interval '1 second' WHERE "Id"=${current.id}`);
    let done=false;for(let i=0;i<100;i++){if(context.sql(`SELECT "State" FROM "MeetingAutomaticReminder" WHERE "Id"=${current.id}`)==='Delivered'){done=true;break;}await delay(100);}assert.equal(done,true);
    await owner.click('Refresh invitations');await ready(owner);await state(owner,'Delivered');assert.equal(await owner.evaluate(`!!document.querySelector('#reminder-minutes')`),false);
    const member=await login('invites-6002','inbox');await member.waitFor(`document.querySelector('.inbox-card .eyebrow')?.textContent.includes('Meeting reminder')`);await member.evaluate(`document.querySelector('.inbox-card button').click()`);await member.waitFor(`!!document.querySelector('.message-detail')`);
    assert.equal(await member.evaluate(`document.querySelector('.message-detail').textContent.includes('Automatic reminder scheduled by a meeting manager.')`),true);assert.equal(await member.evaluate(`document.querySelector('.response-status strong').textContent`),'Pending');
    await member.click('Accept invitation');await member.waitFor(`document.querySelector('.response-status strong')?.textContent==='Accepted'`);
    for(const b of browsers){assert.deepEqual(b.errors,[]);assert.equal(await b.evaluate('window.testTracks.length'),0);}
    await writeFile('.angular/cache/automatic-reminders-browser-evidence.json',JSON.stringify({verifiedAt:new Date().toISOString(),checks:['reviewed UTC due time','schedule/update/cancel/re-enable','stale schedule conflict and refresh','automatic delivery visible in private Inbox','RSVP remains independent','finished schedule read-only','mobile layout','no media capture']},null,2));
    console.log('Verified automatic reminder scheduling, cancellation, conflicts, delivery and mobile layout.');
  }catch(e){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('automatic-reminders-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'));}catch{}}throw e;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser automatic reminder workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_AUTOMATIC_REMINDERS_TEST:'1'}});
  const[code]=await once(child,'exit');process.exitCode=code??1;
}
