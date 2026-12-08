import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mediaBrowser} from './media-browser.mjs';
import {meetingReportFixture} from './meeting-report-fixture.mjs';
import {parseAttendanceCsv} from './attendance-report-contracts.mjs';
export async function verifyMeetingReport(context){
  const f=await meetingReportFixture(context),browsers=[],output=resolve('.angular/cache/meeting-report-downloads-'+Date.now());
  await mkdir(output,{recursive:true});
  async function login(id,label){
    const b=await mediaBrowser(context.apiUrl,label);browsers.push(b);b.downloads=join(output,label);await mkdir(b.downloads,{recursive:true});
    await b.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:b.downloads});
    await b.send('Page.addScriptToEvaluateOnNewDocument',{source:'window.print=()=>window.testPrintCount=(window.testPrintCount||0)+1;'});
    await b.send('Page.navigate',{url:b.appUrl+'meeting-report/'+f.id});await b.waitFor("!!document.querySelector('#username')");
    await b.input('username','report-'+id);await b.input('password',f.password);await b.click('Sign in');
    await b.waitFor("!!document.querySelector('.meeting-report')");return b;
  }
  async function download(b,label,extension){
    const previous=new Set(await readdir(b.downloads));await b.click(label);
    for(let i=0;i<80;i++){const file=(await readdir(b.downloads)).find(n=>n.endsWith(extension)&&!previous.has(n));if(file)return await readFile(join(b.downloads,file),'utf8');await new Promise(r=>setTimeout(r,150));}
    throw new Error('Download did not complete: '+label);
  }
  try{
    const owner=await login(8701,'meeting-report-owner'),member=await login(8702,'meeting-report-member');
    assert.equal(await member.evaluate("document.body.innerText.includes('Private draft')"),false);
    assert.equal(await member.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Download minutes').disabled"),true);
    const html=await download(owner,'Download minutes','.html');assert.match(html,/DRAFT/);assert.doesNotMatch(html,/<script>|<img/);
    assert.equal(parseAttendanceCsv(await download(owner,'Export actions CSV','.csv')).rows.length,1);
    const summary=await download(member,'Download summary','.html');assert.doesNotMatch(summary,/Private draft/);assert.match(summary,/Action items/);
    await owner.click('Print / save PDF');await owner.waitFor('window.testPrintCount===1');
    await owner.screenshot('meeting-report-desktop.png');
    await owner.send('Emulation.setEmulatedMedia',{media:'print'});
    assert.equal(await owner.evaluate("getComputedStyle(document.querySelector('.sidebar')).display"),'none');
    const pdf=await owner.send('Page.printToPDF',{printBackground:true,preferCSSPageSize:true});await writeFile(join(output,'summary-print.pdf'),Buffer.from(pdf.data,'base64'));
    await owner.send('Emulation.setEmulatedMedia',{media:''});
    await owner.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await owner.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
    await owner.screenshot('meeting-report-mobile.png');
    context.sql(`UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingParticipantId"=${f.assignment.meetingParticipantId}`);
    await member.click('Export actions CSV');await member.waitFor("document.body.innerText.includes('access has changed')&&!document.querySelector('.meeting-report')");
    for(const b of browsers)assert.deepEqual(b.errors,[]);
    await writeFile(resolve('.angular/cache/meeting-report-evidence.json'),JSON.stringify({verifiedOn:new Date().toISOString(),downloads:output,checks:['draft privacy','real HTML and CSV downloads','fresh print and PDF generation','print hides application chrome','390px layout','revoked access removes preview']},null,2));
    console.log('Meeting reports verified in two browsers, including downloads and PDF printing.');
  }finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=browser meeting report workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_MEETING_REPORT_TEST:'1'}});
  const[code]=await once(child,'exit');process.exitCode=code??1;
}
