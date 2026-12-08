import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mediaBrowser} from './media-browser.mjs';
import {attendanceReportFixture} from './attendance-report-fixture.mjs';
import {parseAttendanceCsv} from './attendance-report-contracts.mjs';

export async function verifyAttendanceReport(context){
  const f=await attendanceReportFixture(context),browsers=[];
  const output=resolve('.angular/cache/attendance-report-downloads-'+Date.now());await mkdir(output,{recursive:true});
  async function login(employee,label){
    const b=await mediaBrowser(context.apiUrl,label);browsers.push(b);b.downloads=join(output,label);await mkdir(b.downloads,{recursive:true});
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:b.downloads});
    await b.send('Page.navigate',{url:b.appUrl+'meeting-attendance/'+f.id});await b.waitFor(`!!document.querySelector('#username')`);
    await b.input('username','agenda-'+employee);await b.input('password',f.password);await b.click('Sign in');
    await b.waitFor(`!!document.querySelector('a[href*="attendance-report/"]')`);await b.evaluate(`document.querySelector('a[href*="attendance-report/"]').click()`);
    await b.waitFor(`!!document.querySelector('.export-panel')`);return b;
  }
  async function download(b,label){
    const previous=new Set(await readdir(b.downloads));await b.click(label);
    for(let n=0;n<80;n++){
      const file=(await readdir(b.downloads)).find(f=>f.endsWith('.csv')&&!previous.has(f));
      if(file){const bytes=await readFile(join(b.downloads,file));assert.equal(bytes.subarray(0,3).toString('hex'),'efbbbf');return {file,...parseAttendanceCsv(bytes.toString('utf8'))};}
      await new Promise(r=>setTimeout(r,150));
    }
    throw new Error('CSV download did not complete: '+label);
  }
  try{
    const owner=await login(8601,'report-owner'),host=await login(8602,'report-host'),personal=await login(8603,'report-personal');
    assert.equal(await owner.evaluate(`document.querySelectorAll('.report-people tbody tr').length`),5);
    assert.equal(await personal.evaluate(`document.querySelectorAll('.report-people tbody tr').length`),1);
    assert.equal(await personal.evaluate(`document.body.innerText.includes('Mira Patel')`),false);
    await owner.input('report-search','Noah');await owner.waitFor(`document.querySelectorAll('.report-people tbody tr').length===1`);
    const people=await download(owner,'People CSV');assert.equal(people.rows.length,5,'Preview search must not silently narrow the export');assert.match(people.file,/-meeting-people-/);
    assert.equal((await download(owner,'Original records CSV')).rows.length,4);assert.equal((await download(owner,'Room visits CSV')).rows.length,2);
    assert.equal((await download(host,'People CSV')).rows.length,5);
    const own=await download(personal,'People CSV');assert.equal(own.rows.length,1);assert.equal(own.rows[0]['Employee ID'],'8603');assert.match(own.file,/-personal-people-/);
    assert.equal((await download(personal,'Room visits CSV')).rows.length,0);
    await owner.input('report-search','');await owner.screenshot('attendance-report-desktop.png');
    await owner.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'Report must fit mobile while its table scrolls');await owner.screenshot('attendance-report-mobile.png');
    context.sql(`UPDATE "MeetingAttendance" SET "DurationMinutes"=7 WHERE "MeetingAttendanceId"=${f.room}`);
    const changed=await download(owner,'People CSV');assert.equal(changed.rows.find(r=>r['Employee ID']==='8602')['Review state'],'Evidence changed');
    await owner.click('Refresh report');await owner.waitFor(`document.querySelector('.report-people')?.innerText.includes('Evidence changed')`);
    context.sql(`UPDATE "MeetingParticipant" SET "ParticipantRoleId"=92 WHERE "MeetingParticipantId"=${f.initial.assignment.meetingParticipantId}`);
    const demoted=await download(host,'People CSV');assert.equal(demoted.rows.length,1);assert.match(demoted.file,/-personal-/);
    context.sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${f.id} AND "EmployeeId"=8603`);
    const count=(await readdir(personal.downloads)).length;await personal.click('People CSV');await personal.waitFor(`document.body.innerText.includes('access changed') && !document.querySelector('.report-people')`);
    assert.equal((await readdir(personal.downloads)).length,count);
    for(const b of browsers){assert.deepEqual(b.errors,[]);assert.equal(await b.evaluate('window.testTracks.length'),0);}
    await writeFile(resolve('.angular/cache/attendance-report-browser-evidence.json'),JSON.stringify({verifiedOn:new Date().toISOString(),downloads:output,checks:['meeting and personal scopes','real CSV downloads with UTF-8 BOM','all three export kinds','header-only empty export','preview filter does not limit export','fresh data and role recheck','revoked access clears report','mobile layout','no media capture']},null,2));
    console.log('Verified attendance reporting, actual CSV files, privacy, fresh snapshots and mobile layout.');
  }catch(error){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('attendance-report-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'));}catch{}}throw error;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser attendance report workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_ATTENDANCE_REPORT_TEST:'1'}});
  const[code]=await once(child,'exit');process.exitCode=code??1;
}
