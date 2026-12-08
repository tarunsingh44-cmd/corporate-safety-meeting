import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attendanceReviewFixture } from './attendance-review-fixture.mjs';
import { mediaBrowser } from './media-browser.mjs';

export async function verifyAttendanceBrowser(context) {
  const fixture=await attendanceReviewFixture(context), browsers=[];
  const {apiUrl,credentials,sql,request}=context;
  const chooseFilter=(browser,value)=>browser.evaluate(`(()=>{const select=document.querySelector('#attendance-filter');select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  async function login(name,password,label) {
    const browser=await mediaBrowser(apiUrl,label);browsers.push(browser);
    await browser.send('Page.navigate',{url:browser.appUrl+'meeting-details/'+fixture.id});
    await browser.waitFor(`!!document.querySelector('#username')`);
    await browser.input('username',name);await browser.input('password',password);await browser.click('Sign in');
    await browser.waitFor(`document.body.innerText.includes('Workshop attendance review') && !!document.querySelector('a[href*="meeting-attendance/"]')`);
    await browser.evaluate(`document.querySelector('a[href*="meeting-attendance/"]').click()`);
    return browser;
  }
  try {
    const admin=await login(credentials.username,credentials.password,'attendance-admin');
    await admin.waitFor(`document.querySelectorAll('.person-card').length===8`);
    assert.deepEqual(await admin.evaluate(`Array.from(document.querySelectorAll('.review-stats strong')).map(n=>Number(n.textContent))`),[6,5,3,0]);
    await admin.evaluate(`Array.from(document.querySelectorAll('.person-card')).find(p=>p.innerText.includes('Daniel Thomas')).querySelector('summary').click()`);
    assert.equal(await admin.evaluate(`Array.from(document.querySelectorAll('.person-card')).find(p=>p.innerText.includes('Daniel Thomas')).innerText.includes('4 min')`),true);
    assert.equal(await admin.evaluate(`Array.from(document.querySelectorAll('.person-card')).find(p=>p.innerText.includes('Daniel Thomas')).querySelectorAll('tbody tr').length`),2);
    await admin.screenshot('attendance-review-desktop.png');
    await admin.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await admin.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),true,'Attendance review fits mobile with visit tables open');
    await admin.screenshot('attendance-review-mobile.png');
    await chooseFilter(admin,'not-recorded');await admin.waitFor(`document.querySelectorAll('.person-card').length===3`);
    assert.equal(await admin.evaluate(`Array.from(document.querySelectorAll('.person-card')).every(p=>p.innerText.includes('No attendance recorded'))`),true);
    await admin.input('attendance-search','mira');await admin.waitFor(`document.querySelectorAll('.person-card').length===1`);
    assert.equal(await admin.evaluate(`document.querySelector('.person-card').innerText.includes('Mira Patel')`),true);
    await admin.input('attendance-search','');await chooseFilter(admin,'needs-review');await admin.waitFor(`document.querySelectorAll('.person-card').length===1`);
    assert.equal(await admin.evaluate(`document.querySelector('.person-card').innerText.includes('Noah Singh')`),true);
    const personal=await login('review-703',fixture.password,'attendance-personal');
    await personal.waitFor(`document.querySelector('h1')?.textContent==='Your attendance' && document.querySelectorAll('.person-card').length===1`);
    assert.equal(await personal.evaluate(`document.body.innerText.includes('Noah Singh') || document.body.innerText.includes('Asha Rao')`),false);
    await personal.evaluate(`document.querySelector('summary').click()`);await personal.screenshot('attendance-personal.png');
    sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingParticipantId"=${fixture.assignments.get(703).meetingParticipantId}`);
    await personal.click('Refresh attendance');await personal.waitFor(`document.body.innerText.includes('access has changed') && document.querySelectorAll('.person-card').length===0`);
    assert.equal(await personal.evaluate(`document.body.innerText.includes('Daniel Thomas')`),true,'Only the signed-in account name remains in the app shell');
    assert.equal(await personal.evaluate(`document.querySelectorAll('.review-stats').length`),0);
    for(const browser of browsers){assert.deepEqual(browser.errors,[]);assert.equal(await browser.evaluate('window.testTracks.length'),0);}
    const unchanged=fixture.ok(await request('MeetingAttendance/review/'+fixture.id));
    assert.equal(unchanged.people.find(p=>p.employeeId===703).records[0].durationMinutes,4);
    await writeFile('.angular/cache/attendance-browser-evidence.json',JSON.stringify({verifiedAt:new Date().toISOString(),environment:'Chrome, disposable PostgreSQL and API',checks:['meeting-details navigation','roster and snapshot totals','repeat visits exclude time away','unrecorded and duplicate filters','name search','desktop/mobile layout with open visits','personal scope','access revocation clears saved display','no camera/microphone capture']},null,2));
    console.log('Verified attendance review UI, personal access, history, filters and responsive layout.');
  }catch(error){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('attendance-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'));}catch{}}throw error;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser attendance review','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_ATTENDANCE_TEST:'1'}});
  const [code]=await once(child,'exit');process.exitCode=code??1;
}
