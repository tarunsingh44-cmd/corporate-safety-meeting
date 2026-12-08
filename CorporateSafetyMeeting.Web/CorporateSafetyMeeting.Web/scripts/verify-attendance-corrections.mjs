import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {attendanceCorrectionsFixture} from './attendance-corrections-fixture.mjs';
import {mediaBrowser} from './media-browser.mjs';

export async function verifyAttendanceCorrections(context) {
  const f=await attendanceCorrectionsFixture(context),browsers=[];
  async function login(id,label){
    const b=await mediaBrowser(context.apiUrl,label);browsers.push(b);
    await b.send('Page.navigate',{url:b.appUrl+'meeting-attendance/'+f.id});
    await b.waitFor(`!!document.querySelector('#username')`);await b.input('username','agenda-'+id);await b.input('password',f.password);await b.click('Sign in');
    await b.waitFor(`!!document.querySelector('.person-card')`);return b;
  }
  const select=(b,name)=>b.evaluate(`(()=>{const e=document.querySelector('#correction-status');e.value=[...e.options].find(o=>o.textContent===${JSON.stringify(name)}).value;e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const confirm=b=>b.evaluate(`document.querySelector('#correction-confirm').click()`);
  const editFirst=(b,text)=>b.evaluate(`Array.from(document.querySelector('.person-card').querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(text)}).click()`);
  try{
    const owner=await login(8101,'attendance-correction-owner'),host=await login(8102,'attendance-correction-host'),attendee=await login(8103,'attendance-correction-attendee');
    assert.equal(await host.evaluate(`document.body.innerText.includes('Review attendance')`),false);
    assert.equal(await attendee.evaluate(`document.querySelectorAll('.person-card').length`),1);
    await editFirst(owner,'Review attendance');await owner.waitFor(`!!document.querySelector('#correction-status')`);
    await select(owner,'Present');await owner.waitFor(`!!document.querySelector('#correction-duration')`);await owner.input('correction-duration','4');await owner.input('correction-reason','Confirmed four minutes over two room visits.');await confirm(owner);await owner.click('Save reviewed attendance');
    await owner.waitFor(`document.querySelector('.reviewed-outcome')?.textContent.includes('Revision 1') && !document.querySelector('form')`);
    await owner.evaluate(`document.querySelector('.record-details').open=true`);assert.equal(await owner.evaluate(`document.querySelectorAll('.record-details tbody tr').length`),2);
    await owner.click('Review history');await owner.waitFor(`document.querySelectorAll('.correction-history article').length===1`);
    await owner.screenshot('attendance-correction-desktop.png');
    await host.click('Refresh attendance');await host.waitFor(`!!document.querySelector('.reviewed-outcome')`);assert.equal(await host.evaluate(`document.body.innerText.includes('Withdraw outcome')`),false);
    await owner.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await editFirst(owner,'Review again');await owner.waitFor(`!!document.querySelector('#correction-reason')`);
    assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);await owner.screenshot('attendance-correction-mobile.png');await owner.click('Cancel');
    await editFirst(owner,'Withdraw outcome');await owner.input('correction-reason','The organizer is checking a revised account of the visit.');await confirm(owner);await owner.click('Confirm withdrawal');
    await owner.waitFor(`document.querySelector('.reviewed-outcome')?.textContent.includes('Outcome withdrawn') && !document.querySelector('form')`);
    await editFirst(owner,'Review again');await owner.waitFor(`!!document.querySelector('#correction-status')`);await select(owner,'Late');await owner.input('correction-reason','Confirmed the late arrival with the host.');await confirm(owner);
    context.sql(`UPDATE "MeetingAttendance" SET "DurationMinutes"=5 WHERE "MeetingAttendanceId"=${f.room}`);
    await owner.click('Save reviewed attendance');await owner.waitFor(`document.body.innerText.includes('Refresh attendance before continuing') && !document.querySelector('.person-card')`);
    await owner.click('Refresh attendance');await owner.waitFor(`!!document.querySelector('.person-card')`);await editFirst(owner,'Review again');await owner.waitFor(`!!document.querySelector('#correction-status')`);await select(owner,'Late');await owner.input('correction-reason','Rechecked the updated evidence.');await confirm(owner);await owner.click('Save reviewed attendance');
    await owner.waitFor(`document.querySelector('.reviewed-outcome')?.innerText.includes('Late') && !document.querySelector('form')`);
    await owner.click('Review history');await owner.waitFor(`document.querySelectorAll('.correction-history article').length===3`);
    const missing=f.ok(await f.owner.request('MeetingAttendance/review/'+f.id)).people.find(p=>p.employeeId===8103);
    f.ok(await f.owner.request(`AttendanceCorrections/${f.id}/8103`,{version:null,sourceToken:missing.sourceToken,reason:'Confirmed the excused absence with the attendee.',confirmed:true,attendanceStatusId:115,durationMinutes:null},'PUT'));
    await attendee.click('Refresh attendance');await attendee.waitFor(`document.querySelector('.reviewed-outcome')?.innerText.includes('Excused')`);await attendee.click('Review history');await attendee.waitFor(`document.querySelectorAll('.correction-history article').length===1`);
    assert.equal(await attendee.evaluate(`document.body.innerText.includes('Mira Patel')`),false);
    context.sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${f.id} AND "EmployeeId"=8103`);
    await attendee.click('Refresh attendance');await attendee.waitFor(`!document.querySelector('.person-card') && document.body.innerText.includes('access has changed')`);
    for(const b of browsers){assert.deepEqual(b.errors,[]);assert.equal(await b.evaluate('window.testTracks.length'),0);}
    await writeFile(resolve('.angular/cache/attendance-corrections-verification.json'),JSON.stringify({verifiedOn:new Date().toISOString(),checks:['organizer review','host read-only','attendee own record','original visits retained','required evidence','withdraw/reapprove history','stale evidence conflict','mobile layout','access revoked','no media capture']},null,2));
    console.log('Verified reviewed attendance, retained evidence, roles, history, conflicts and mobile layout.');
  }catch(e){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('attendance-correction-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'));}catch{}}throw e;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser attendance correction workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_ATTENDANCE_CORRECTIONS_TEST:'1'}});
  const[code]=await once(child,'exit');process.exitCode=code??1;
}
