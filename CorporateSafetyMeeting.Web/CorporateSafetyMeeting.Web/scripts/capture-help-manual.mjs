// Real application screenshots using an isolated API and disposable PostgreSQL database.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaBrowser } from './media-browser.mjs';

export async function captureHelpManual({ apiUrl, request, setupKey, sql, authClient }) {
  const output=resolve('docs/manual-assets');await mkdir(output,{recursive:true});
  const browsers=[],shots=[];
  const adminLogin={username:'jordan.admin',password:'Training-admin-only-2026!'};
  const temporary='Training-temporary-only-2026!', personal='Training-personal-only-2026!';
  const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body.data;};
  async function browser(name){const b=await mediaBrowser(apiUrl,'manual-'+name);browsers.push(b);await b.send('Emulation.setDeviceMetricsOverride',{width:1280,height:960,deviceScaleFactor:1,mobile:false});return b;}
  const navigate=(b,path)=>b.send('Page.navigate',{url:b.appUrl+path});
  const field=(b,selector,value)=>b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw new Error('Field missing');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  async function select(b,selector,label){await b.waitFor(`Array.from(document.querySelector(${JSON.stringify(selector)})?.options??[]).some(o=>o.textContent.trim().includes(${JSON.stringify(label)}))`);await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const options=Array.from(e.options);e.value=(options.find(o=>o.textContent.trim()===${JSON.stringify(label)})??options.find(o=>o.textContent.trim().includes(${JSON.stringify(label)}))).value;e.dispatchEvent(new Event('change',{bubbles:true}));})()`);}
  async function signIn(b,username,password){await navigate(b,'login');await b.waitFor(`!!document.querySelector('#username')`);await b.input('username',username);await b.input('password',password);await b.click('Sign in');await b.waitFor(`!!document.querySelector('.sidebar')`);}
  async function capture(b,file,title,selector='#main-content',next=false){
    await b.waitFor(`!!document.querySelector(${JSON.stringify(selector)}) && !document.querySelector('vite-error-overlay')`);
    await b.evaluate(`(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));})()`);
    const clip=await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const r=e.getBoundingClientRect();const bottom=${next?'e.nextElementSibling?.getBoundingClientRect().bottom??r.bottom':'r.bottom'};return {x:Math.max(0,r.x+scrollX),y:Math.max(0,r.y+scrollY),width:r.width,height:Math.min(bottom-r.top,1500),scale:1};})()`);
    const image=await b.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});
    await writeFile(resolve(output,file),Buffer.from(image.data,'base64'));
    shots.push({file,title,width:clip.width,height:clip.height});console.log('Captured '+file);
  }
  try {
    sql(`UPDATE "Employees" SET "EmployeeName"='Jordan Lee',"EmployeeCode"='SAF001' WHERE "EmployeeId"=31;
      UPDATE "Employees" SET "EmployeeName"='Asha Rao',"EmployeeCode"='SAF002' WHERE "EmployeeId"=33;
      INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
      (802,'Daniel Thomas','SAF003','daniel@example.invalid','N'),(803,'Mira Patel','SAF004','mira@example.invalid','N'),(804,'Noah Singh','SAF005','noah@example.invalid','N');
      UPDATE "MeetingType" SET "MeetingTypeName"='Safety briefing' WHERE "MeetingTypeId"=21;
      UPDATE "MeetingType" SET "MeetingTypeName"='Incident review' WHERE "MeetingTypeId"=22;
      INSERT INTO "ParticipantRoleMaster" ("ParticipantRoleId","RoleName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (194,'Co Host','N');
      INSERT INTO "AgendaStatusMaster" ("AgendaStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (151,'Pending','N'),(152,'Completed','N'),(154,'In Progress','N'),(155,'Skipped','N'),(156,'Deferred','N');
      INSERT INTO "ActionItemStatusMaster" ("ActionItemStatusId","StatusName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (201,'Open','N'),(202,'In Progress','N'),(203,'Completed','N'),(204,'Cancelled','N');
      INSERT INTO "PriorityMaster" ("PriorityId","PriorityName","IsDeleted") OVERRIDING SYSTEM VALUE VALUES (211,'Medium','N'),(212,'High','N');`);
    const admin=await browser('admin');await navigate(admin,'login');await admin.waitFor(`!!document.querySelector('#setup-key')`);
    await capture(admin,'01-setup.png','First-time administrator setup — fields left empty','.auth-form-wrap');
    ok(await request('auth/setup',{...adminLogin,setupKey,displayName:'Jordan Lee',email:'jordan@example.invalid',employeeCode:'SAF001'}));
    ok(await request('auth/login',adminLogin));
    await admin.send('Page.reload',{ignoreCache:true});await admin.waitFor(`!!document.querySelector('#username')&&!document.querySelector('#setup-key')`);
    await capture(admin,'02-sign-in.png','Normal sign-in form','.auth-form-wrap');
    await signIn(admin,adminLogin.username,adminLogin.password);await navigate(admin,'accounts');await admin.click('Add account');
    await select(admin,'#new-account-employee','Asha Rao');await admin.input('new-account-username','asha.organizer');await select(admin,'#account-role','Organizer');
    await capture(admin,'03-create-account.png','Administrator creates an organizer account; passwords are not shown','.account-editor');
    await admin.input('temporary-password',temporary);await admin.input('temporary-confirmation',temporary);await admin.click('Create account');
    await admin.waitFor(`!document.querySelector('#temporary-password')`);
    for(const [employeeId,username] of [[802,'daniel.host'],[803,'mira.participant']])ok(await request('accounts',{employeeId,username,role:'Employee',temporaryPassword:temporary}));
    await admin.click('Refresh');await admin.waitFor(`document.querySelectorAll('tbody tr').length===4`);await capture(admin,'04-accounts.png','Four separate accounts and their workspace roles','section.panel');
    await navigate(admin,'employees');await admin.waitFor(`document.querySelectorAll('.directory-table tbody tr').length===5`);await capture(admin,'27-employees.png','Employee directory with profiles and linked login access','.directory-table');
    const organizer=await browser('organizer');await signIn(organizer,'asha.organizer',temporary);await organizer.waitFor(`!!document.querySelector('#current-password')`);
    await capture(organizer,'05-first-password.png','First sign-in requires a personal password','section.panel');
    await organizer.input('current-password',temporary);await organizer.input('new-password',personal);await organizer.input('confirm-new-password',personal);await organizer.click('Change password');
    await organizer.waitFor(`!!document.querySelector('#username')`);await signIn(organizer,'asha.organizer',personal);
    const owner=authClient();await owner.request('auth/session');ok(await owner.request('auth/login',{username:'asha.organizer',password:personal}));
    for(const username of ['daniel.host','mira.participant']){const c=authClient();await c.request('auth/session');ok(await c.request('auth/login',{username,password:temporary}));ok(await c.request('auth/password',{currentPassword:temporary,newPassword:personal}));}
    await navigate(organizer,'meetings');await organizer.click('+ Create Meeting');
    await field(organizer,'input[placeholder="Example: CSM"]','SAFE');await field(organizer,'input[placeholder="Enter meeting title"]','Weekly safety briefing');
    await select(organizer,'.form-grid select:nth-of-type(1)','Safety briefing');
    await select(organizer,'.form-group:has(label) select:has(option[value="N"])','Yes');
    // Selects without ids are addressed through their option labels, matching the existing UI.
    await select(organizer,'select:has(option):not([id])','Safety briefing');
    await organizer.evaluate(`(()=>{const s=Array.from(document.querySelectorAll('select')).find(e=>Array.from(e.options).some(o=>o.textContent.trim()==='Online'));s.value=Array.from(s.options).find(o=>o.textContent.trim()==='Online').value;s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await capture(organizer,'06-series.png','Create the Weekly safety briefing meeting series','.form-container');await organizer.click('Save Meeting');
    await organizer.waitFor(`!document.querySelector('.form-container')&&document.querySelector('tbody')?.innerText.includes('Weekly safety briefing')`);
    const series=ok(await owner.request('MeetingSeries')).find(s=>s.title==='Weekly safety briefing');assert.equal(series.isRecurring,'Y');
    await navigate(organizer,'schedules');await organizer.click('+ Create Schedule');await select(organizer,'#schedule-series','Weekly safety briefing');
    await organizer.input('schedule-date','2026-11-06');await organizer.input('schedule-start','09:30');await organizer.input('schedule-end','10:00');await organizer.input('schedule-zone','Asia/Kolkata');await select(organizer,'#schedule-online','Yes');
    await capture(organizer,'07-schedule.png','Schedule the meeting in Asia/Kolkata with online attendance enabled','form.form-container');await organizer.click('Save Schedule');
    await organizer.waitFor(`!document.querySelector('form')&&document.querySelector('tbody')?.innerText.includes('Weekly safety briefing')`);
    await navigate(organizer,'recurrence');await select(organizer,'#recurrence-series','Weekly safety briefing');await organizer.click('Configure recurrence');
    await select(organizer,'#recurrence-frequency','Weekly');await organizer.input('recurrence-interval','1');
    await organizer.evaluate(`Array.from(document.querySelectorAll('label')).find(l=>l.textContent.trim()==='Friday').querySelector('input').click()`);
    await select(organizer,'#recurrence-end-type','After a number');await organizer.input('recurrence-count','3');
    await capture(organizer,'08-recurrence.png','Repeat every Friday for three intended occurrences','section:has(#rule-heading)');await organizer.click('Save recurrence');
    await organizer.waitFor(`!document.querySelector('form')`);await organizer.click('Generate occurrences');await organizer.waitFor(`document.querySelectorAll('tbody tr').length===3`);
    await capture(organizer,'09-generation.png','Generation creates three dated meeting occurrences','section:has(#generation-heading)',true);
    const meetings=ok(await owner.request('MeetingOccurrence')).filter(m=>m.meetingSeriesId===series.meetingSeriesId).sort((a,b)=>a.occurrenceDate.localeCompare(b.occurrenceDate));
    assert.deepEqual(meetings.map(m=>m.occurrenceDate),['2026-11-06','2026-11-13','2026-11-20']);const id=meetings[0].meetingOccurrenceId;
    await navigate(organizer,'participants?occurrenceId='+id);await organizer.click('+ Add participant');await select(organizer,'#participant-employee','Daniel Thomas');await select(organizer,'#participant-role','Host');await select(organizer,'#participant-invitation','Pending');
    await capture(organizer,'11-participant-form.png','Assign Daniel as this occurrence’s Host; attendance stays Not recorded','form.form-container');await organizer.click('Save participant');await organizer.waitFor(`!document.querySelector('form')`);
    for(const [employeeId,role] of [[33,194],[803,92],[804,92]])ok(await owner.request('MeetingParticipant',{meetingOccurrenceId:id,employeeId,participantRoleId:role,invitationStatusId:101,isRequired:'Y'}));
    await organizer.click('Refresh');await organizer.waitFor(`document.querySelectorAll('tbody tr').length===4`);await capture(organizer,'12-participants.png','Four participants assigned to the first occurrence');
    assert.equal(ok(await owner.request('MeetingParticipant/occurrence/'+id)).find(p=>p.employeeId===802).participantRoleName,'Host');
    for(const [sequenceNo,agendaTitle,presenterEmployeeId,estimatedMinutes] of [[1,'Review safety observations',802,15],[2,'Agree training priorities',803,10]])
      ok(await owner.request('MeetingAgenda',{meetingOccurrenceId:id,sequenceNo,agendaTitle,presenterEmployeeId,estimatedMinutes,agendaDescription:'Review the findings and agree next steps.',remarks:'Bring the inspection notes.'}));
    await navigate(organizer,'meeting-agenda/'+id);await organizer.waitFor(`document.querySelectorAll('.agenda-card').length===2`);await capture(organizer,'28-agenda.png','Ordered agenda with presenters and estimates','.agenda-list');
    const physical=ok(await owner.request('MeetingSeries',{meetingCodePrefix:'SITE',title:'Site safety walk-through',meetingTypeId:22,meetingModeId:12,isRecurring:'N',isActive:'Y'}));
    ok(await owner.request('MeetingSchedule',{meetingSeriesId:physical.meetingSeriesId,startDate:'2026-11-07',startTime:'11:00:00',endTime:'11:30:00',timeZone:'Asia/Kolkata',physicalLocation:'Safety training hall',onlineMeetingEnabled:'N'}));
    await navigate(organizer,'recurrence');await select(organizer,'#recurrence-series','Site safety walk-through');await organizer.click('Generate one occurrence');await organizer.waitFor(`document.querySelectorAll('tbody tr').length===1`);
    await capture(organizer,'10-one-off.png','Use Recurrence to generate a one-off meeting too','section:has(#generation-heading)',true);
    const physicalMeeting=ok(await owner.request('MeetingOccurrence')).find(m=>m.meetingSeriesId===physical.meetingSeriesId);
    await navigate(organizer,'dashboard');await organizer.waitFor(`document.querySelectorAll('.meeting-card').length===4`);await capture(organizer,'13-dashboard.png','Organizer dashboard showing generated occurrences','body');
    await navigate(organizer,'meeting-details/'+id);await organizer.waitFor(`!!document.querySelector('.information-grid')`);await capture(organizer,'14-details.png','Scheduled occurrence: controls, information, participants and attendance');
    await navigate(organizer,'meeting-details/'+meetings[1].meetingOccurrenceId);await organizer.click('Reschedule');await organizer.input('reschedule-start','2026-11-13T10:00:00');await organizer.input('reschedule-end','2026-11-13T10:30:00');
    await capture(organizer,'15-reschedule.png','Reschedule a single occurrence before it starts','.lifecycle-panel');await organizer.click('Save new schedule');await organizer.waitFor(`!document.querySelector('.lifecycle-form')`);
    await navigate(organizer,'meeting-details/'+meetings[2].meetingOccurrenceId);await organizer.click('Cancel meeting');await organizer.input('cancellation-reason','Training example: venue unavailable.');
    await capture(organizer,'16-cancel.png','Cancel a future occurrence with an explicit reason','.lifecycle-panel');await organizer.click('Confirm cancel');await organizer.waitFor(`document.querySelector('.page-header')?.innerText.includes('Cancelled')`);
    const host=await browser('host');await signIn(host,'daniel.host',personal);await navigate(host,'meeting-details/'+id);await host.click('Start meeting');
    await capture(host,'17-start.png','Assigned Host confirms the start; organizer-only controls are absent','.lifecycle-panel');await host.click('Confirm start');await host.waitFor(`document.body.innerText.includes('Meeting started successfully.')`);
    await navigate(host,'meeting-room/'+id);await host.waitFor(`!!document.querySelector('.lobby')&&!document.querySelector('button[disabled]')`);await capture(host,'18-lobby.png','Opening the room does not join attendance or turn on devices');
    await host.click('Join room');await host.waitFor(`document.body.innerText.includes('Connect camera & mic')`);await capture(host,'19-media-options.png','After joining: choose camera/mic, audio only or listen only','.media-panel');
    const participant=await browser('participant');await signIn(participant,'mira.participant',personal);
    for(const b of [organizer,participant]){await navigate(b,'meeting-room/'+id);await b.click('Join room');await b.waitFor(`document.body.innerText.includes('Connect camera & mic')`);}
    for(const b of [host,organizer,participant])await b.click('Connect camera & mic');
    for(const b of [host,organizer,participant])await b.waitFor(`window.testPeers.filter(p=>p.connectionState==='connected').length===2 && Array.from(document.querySelectorAll('video')).filter(v=>!v.muted&&v.videoWidth>0).length===2`);
    await host.waitFor(`(async()=>{let frames=0;for(const pc of window.testPeers)for(const s of (await pc.getStats()).values())if(s.type==='inbound-rtp'&&s.kind==='video')frames+=s.framesDecoded||0;return frames>5;})()`);
    await capture(host,'20-live-call.png','Three real browser connections using synthetic camera/microphone devices','.media-panel');await capture(host,'21-media-controls.png','Controls for microphone, camera, reconnect and media disconnect','.media-controls');
    await participant.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await participant.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),true);await capture(participant,'27-mobile-room.png','The meeting room on a narrow screen','.media-panel');
    await participant.click('Leave room');await participant.waitFor(`document.body.innerText.includes('You left the room')`);await participant.click('Join room');await participant.waitFor(`document.body.innerText.includes('2 visits')`);assert.equal(await participant.evaluate(`window.testTracks.some(t=>t.readyState==='live')`),false);
    await host.click('End meeting for everyone');await capture(host,'22-end.png','Ending for everyone requires confirmation','.room-controls');await host.click('Confirm end for everyone');
    for(const b of [host,organizer,participant])await b.waitFor(`document.body.innerText.includes('The meeting has ended')`);
    await capture(host,'23-ended.png','The meeting has ended and offers the attendance review link');
    const minutes=ok(await owner.request('MeetingMinutes',{meetingOccurrenceId:id,summary:'Reviewed inspection findings and training priorities.',discussion:'The team discussed housekeeping and refresher training.',decision:'Asha will arrange a refresher briefing before the next shift.',conclusion:'Review progress at the next safety meeting.'}));
    ok(await owner.request('MeetingMinutes/'+minutes.meetingMinutesId+'/finalize',{version:minutes.version}));
    await navigate(organizer,'meeting-minutes/'+id);await organizer.waitFor(`document.querySelector('#minutes-record-title')?.textContent==='Finalized minutes'`);await capture(organizer,'29-minutes.png','Finalized minutes with summary, discussion, decisions and conclusion','.minutes-document');
    for(const [assignedToEmployeeId,actionDescription,targetDate] of [[803,'Arrange a refresher briefing for the next shift.',new Date(Date.now()-86400000).toISOString().slice(0,10)],[802,'Inspect emergency exits and confirm clear access.',new Date(Date.now()+7*86400000).toISOString().slice(0,10)]])
      ok(await owner.request('MeetingActionItem',{meetingOccurrenceId:id,assignedToEmployeeId,actionDescription,targetDate,priorityId:212}));
    await navigate(organizer,'meeting-actions/'+id);await organizer.waitFor(`document.querySelectorAll('.action-card').length===2`);await capture(organizer,'30-actions.png','Actions with owners, due dates and overdue indicators','.action-list');
    await navigate(organizer,'meeting-attendance/'+id);await organizer.waitFor(`document.querySelectorAll('.person-card').length===4`);await organizer.evaluate(`Array.from(document.querySelectorAll('.person-card')).find(p=>p.innerText.includes('Mira Patel')).querySelector('summary').click()`);await capture(organizer,'24-attendance.png','Organizer review includes repeat visits and a participant with no record');
    await capture(organizer,'24a-attendance-totals.png','Four assignments, three recorded attendees, one unrecorded and no open visits','.review-stats');
    await capture(organizer,'24b-attendance-visits.png','Mira’s two separate room visits','article[aria-label="Mira Patel"]');
    await participant.send('Emulation.setDeviceMetricsOverride',{width:1280,height:960,deviceScaleFactor:1,mobile:false});await navigate(participant,'meeting-attendance/'+id);await participant.waitFor(`document.querySelector('h1')?.textContent==='Your attendance'`);await participant.evaluate(`document.querySelector('summary').click()`);await capture(participant,'25-personal-attendance.png','Mira can review only her own attendance');
    ok(await owner.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:physicalMeeting.meetingOccurrenceId}));await navigate(organizer,'meeting-room/'+physicalMeeting.meetingOccurrenceId);await organizer.click('Join room');await organizer.waitFor(`document.body.innerText.includes('attendance-only')`);await capture(organizer,'26-physical-room.png','Physical meeting: location and attendance, without media controls');await organizer.click('Leave room');ok(await owner.request('MeetingOccurrence/EndMeeting',{meetingOccurrenceId:physicalMeeting.meetingOccurrenceId}));
    await navigate(organizer,'dashboard');await organizer.waitFor(`document.querySelectorAll('.meeting-card').length===4`);await organizer.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await organizer.evaluate(`document.querySelector('.menu-toggle').click()`);await capture(organizer,'28-mobile-menu.png','Use the menu button to reach workspace pages on mobile','body');
    // Capture invitation flows on a separate future occurrence after the lifecycle walkthrough.
    const invitationId=meetings[1].meetingOccurrenceId;
    ok(await owner.request('MeetingOccurrence/RescheduleMeeting',{meetingOccurrenceId:invitationId,scheduledStartDateTime:'2028-02-01T09:00:00',scheduledEndDateTime:'2028-02-01T10:00:00',physicalLocation:'Safety training room'}));
    for(const [employeeId,participantRoleId] of [[802,91],[803,92]])ok(await owner.request('MeetingParticipant',{meetingOccurrenceId:invitationId,employeeId,participantRoleId,invitationStatusId:101,isRequired:'Y'}));
    await organizer.send('Emulation.setDeviceMetricsOverride',{width:1280,height:960,deviceScaleFactor:1,mobile:false});
    await navigate(organizer,'meeting-invitations/'+invitationId);await organizer.waitFor(`!!document.querySelector('#invitation-zone')`);await organizer.input('invitation-zone','Asia/Kolkata');await organizer.input('invitation-instructions','Review the agenda before joining. Open the room from meeting details when the host starts.');await organizer.click('Preview invitation');await organizer.waitFor(`!!document.querySelector('.invitation-preview')`);
    await capture(organizer,'31-invitations.png','Review the confirmed time zone, meeting details and recipients','.invitation-preview');await organizer.evaluate(`document.querySelector('#invitation-reviewed').click()`);await organizer.click('Publish to inboxes');await organizer.waitFor(`document.body.innerText.includes('2 invitation(s) published')`);
    await navigate(participant,'inbox');await participant.waitFor(`!!document.querySelector('.inbox-card')`);await participant.click('Open message');await participant.waitFor(`!!document.querySelector('.response-buttons')`);await participant.click('Accept invitation');await participant.waitFor(`document.querySelector('.response-status strong')?.textContent==='Accepted'`);
    await capture(participant,'32-inbox.png','An attendee reads the invitation and responds Accepted','.message-detail');
    await organizer.input('reminder-minutes','60');await organizer.evaluate(`document.querySelector('#automatic-reviewed').click()`);await organizer.click('Schedule automatic reminder');await organizer.waitFor(`document.querySelector('.reminder-table')?.innerText.includes('Scheduled')`);
    await capture(organizer,'33-automatic-reminders.png','An optional reminder schedule with its UTC due time and delivery status','.automatic-reminders');
    const discussion=[];
    for(const [sequenceNo,agendaTitle] of [[1,'Review safety observations'],[2,'Agree training priorities']])discussion.push(ok(await owner.request('MeetingAgenda',{meetingOccurrenceId:invitationId,sequenceNo,agendaTitle,estimatedMinutes:15,presenterEmployeeId:802})));
    ok(await owner.request('MeetingOccurrence/StartMeeting',{meetingOccurrenceId:invitationId}));
    let covered=ok(await owner.request('MeetingAgenda/'+discussion[0].meetingAgendaId+'/progress',{version:discussion[0].version,action:'start'}));
    ok(await owner.request('MeetingAgenda/'+covered.meetingAgendaId+'/progress',{version:covered.version,action:'complete',note:'Inspection priorities agreed.'}));
    ok(await owner.request('MeetingAgenda/'+discussion[1].meetingAgendaId+'/progress',{version:discussion[1].version,action:'start'}));
    await navigate(organizer,'meeting-agenda/'+invitationId);await organizer.waitFor(`document.querySelector('.discussion-summary')?.innerText.includes('1 / 2 completed')`);await capture(organizer,'34-agenda-progress.png','Completed and In Progress topics with authorized discussion controls','.agenda-list');
    await navigate(organizer,'meeting-attendance/'+id);await organizer.waitFor(`document.querySelectorAll('.person-card').length===4`);
    await organizer.input('attendance-search','Mira Patel');await organizer.waitFor(`document.querySelectorAll('.person-card').length===1`);await organizer.click('Review attendance');
    await select(organizer,'#correction-status','Present');await organizer.input('correction-reason','The host confirmed participation across both room visits. Original visit times are retained.');
    await organizer.evaluate(`document.querySelector('#correction-confirm').click()`);await organizer.click('Save reviewed attendance');
    await organizer.waitFor(`!!document.querySelector('.reviewed-outcome') && !document.querySelector('.correction-form')`);await organizer.evaluate(`document.querySelector('.record-details').open=true`);
    await capture(organizer,'35-attendance-corrections.png','A reviewed outcome remains separate from the original room visits','article[aria-label="Mira Patel"]');
    await navigate(organizer,'attendance-report/'+id);await organizer.waitFor(`document.querySelectorAll('.report-people tbody tr').length===4`);
    await capture(organizer,'36-attendance-report.png','Download separate people, original-record and room-visit CSV files','.export-panel');
    for(const b of browsers)assert.deepEqual(b.errors,[]);
    await writeFile(resolve(output,'manifest.json'),JSON.stringify({capturedAt:new Date().toISOString(),source:'Current Angular app with disposable API/database; fictional training users; synthetic camera/microphone',shots},null,2));
    console.log('Manual walkthrough completed; '+shots.length+' screenshots captured.');
  }catch(error){for(let i=0;i<browsers.length;i++){try{await browsers[i].screenshot('manual-failure-'+i+'.png');console.log(await browsers[i].evaluate('document.body.innerText'));}catch{}}throw error;}
  finally{await Promise.allSettled(browsers.map(b=>b.close()));}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const child=spawn(process.execPath,['--test','--test-name-pattern=manual screenshot walkthrough','scripts/api-contracts.test.mjs'],{windowsHide:true,stdio:'inherit',env:{...process.env,CSM_MANUAL_SCREENSHOTS:'1',CSM_TEST_BOOTSTRAP:'1'}});
  const [code]=await once(child,'exit');process.exitCode=code??1;
}
