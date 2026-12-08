import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';import {once} from 'node:events';import {resolve} from 'node:path';import {fileURLToPath} from 'node:url';
import {mediaBrowser} from './media-browser.mjs';import {meetingReportFixture} from './meeting-report-fixture.mjs';
export async function verifyInsights(context){
 const f=await meetingReportFixture(context,8800);f.ok(await f.member.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:f.id}));
 context.sql(`UPDATE "MeetingSeries" SET "Department"='Safety' WHERE "MeetingSeriesId"=(SELECT "MeetingSeriesId" FROM "MeetingOccurrence" WHERE "MeetingOccurrenceId"=${f.id})`);
 const b=await mediaBrowser(context.apiUrl,'insights');
 try{
  await b.send('Page.navigate',{url:b.appUrl+'insights'});await b.waitFor("!!document.querySelector('#username')");
  await b.input('username','report-8801');await b.input('password',f.password);await b.click('Sign in');await b.waitFor("!!document.querySelector('#insights-from')");
  await b.input('insights-from','2027-12-01');await b.input('insights-to','2027-12-31');await b.click('Apply filters');await b.waitFor("document.querySelector('.queue')?.innerText.includes('Report attendee')");
  assert.equal(await b.evaluate("document.body.innerText.includes('Ready for approval review')"),true);
  await b.screenshot('meeting-insights-desktop.png');await b.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.equal(await b.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);await b.screenshot('meeting-insights-mobile.png');
  await b.input('insights-from','2028-01-01');await b.input('insights-to','2028-01-31');await b.click('Apply filters');await b.waitFor("document.body.innerText.includes('No meetings match these filters')");
  assert.equal(await b.evaluate("document.querySelector('.queue')?.innerText.includes('Report attendee')"),false);assert.deepEqual(b.errors,[]);
  console.log('Insights filters, action/approval queues and mobile layout verified.');
 }finally{await b.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const c=spawn(process.execPath,['--test','--test-name-pattern=browser insights workflow','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_INSIGHTS_TEST:'1'}});const[code]=await once(c,'exit');process.exitCode=code??1;
}
