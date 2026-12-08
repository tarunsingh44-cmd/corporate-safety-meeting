import {CommonModule} from '@angular/common';
import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController,provideHttpClientTesting} from '@angular/common/http/testing';
import {ComponentFixture,TestBed} from '@angular/core/testing';
import {FormsModule} from '@angular/forms';
import {ActivatedRoute,RouterModule,convertToParamMap} from '@angular/router';
import {BehaviorSubject} from 'rxjs';
import {InvitationSnapshot,InvitationPage,InboxMessage} from '../../core/services/invitations.service';
import {InvitationContent} from './invitation-content';
import {MeetingInvitationsPage} from './meeting-invitations';
import {Inbox} from './inbox';
import {WorkCounts} from '../../core/services/my-work.service';
const snapshot:InvitationSnapshot={meetingOccurrenceId:42,meetingCode:'INV42',title:'Safety briefing',modeId:11,modeName:'Online',localStart:'2028-02-01T09:00:00',localEnd:'2028-02-01T10:00:00',timeZone:'Asia/Kolkata',startUtc:'2028-02-01T03:30:00Z',endUtc:'2028-02-01T04:30:00Z',location:'Training room',meetingLink:null,instructions:'Review the agenda.'};
const person={participantId:5,employeeId:13,employeeName:'Mira Patel',employeeCode:'EMP13',eligible:true,response:null,respondedOn:null,publishedOn:null,readOn:null};
const data:InvitationPage={timeZone:'Asia/Kolkata',meetingOccurrenceId:42,meetingCode:'INV42',meetingTitle:'Safety briefing',statusName:'Scheduled',canPublish:true,canRemind:false,message:'Preview before publishing.',invitationId:null,revision:null,snapshot:null,current:false,automaticReminders:[],people:[person,{...person,participantId:6,employeeId:14,eligible:false}]};
const message:InboxMessage={id:7,meetingOccurrenceId:42,invitationId:2,revision:1,kind:'Invitation',note:null,createdOn:'2026-11-06T09:00:00',readOn:null,response:'Pending',respondedOn:null,version:'101',snapshot,meetingStatus:'Scheduled',canRespond:true,responseMessage:'Respond for this invitation.'};
const reminder={id:9,invitationId:2,meetingOccurrenceId:42,revision:1,minutesBefore:60,dueOn:'2028-02-01T02:30:00',state:'Scheduled',scheduledBy:13,createdOn:'2026-11-06T09:00:00',modifiedOn:'2026-11-06T09:00:00',modifiedBy:13,finishedOn:null,deliveredCount:0,result:null,version:'201'};
const published={...data,invitationId:2,canRemind:true,current:true,revision:1,snapshot};
describe('Invitation manager',()=>{
  let fixture:ComponentFixture<MeetingInvitationsPage>,page:MeetingInvitationsPage,http:HttpTestingController,params:BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const load=(p=data,id=42)=>{http.expectOne('/api/invitations/occurrence/'+id).flush({success:true,data:p});fixture.detectChanges();};
  const preview=()=>{page.timeZone='Asia/Kolkata';page.instructions='Review the agenda.';page.prepare();http.expectOne('/api/invitations/occurrence/42/preview').flush({success:true,data:{previewToken:'A'.repeat(64),snapshot,recipients:[person]}});fixture.detectChanges();};
  beforeEach(()=>{params=new BehaviorSubject(convertToParamMap({id:'42'}));TestBed.configureTestingModule({declarations:[MeetingInvitationsPage,InvitationContent],imports:[CommonModule,FormsModule,RouterModule.forRoot([])],providers:[provideHttpClient(),provideHttpClientTesting(),{provide:ActivatedRoute,useValue:{paramMap:params}}]});fixture=TestBed.createComponent(MeetingInvitationsPage);page=fixture.componentInstance;http=TestBed.inject(HttpTestingController);fixture.detectChanges();});
  afterEach(()=>{fixture.destroy();http.verify({ignoreCancelled:true});});
  it('selects only eligible recipients and cannot publish without a reviewed preview',()=>{
    load();expect(page.selected()).toEqual([5]);page.toggle(data.people[1]);expect(page.selected()).toEqual([5]);page.publish();http.expectNone('/api/invitations/occurrence/42/publish');preview();page.publish();http.expectNone('/api/invitations/occurrence/42/publish');expect(fixture.nativeElement.textContent).toContain('03:30');
  });
  it('publishes the frozen previewed fields and token once after review',()=>{
    load();preview();page.instructions='Changed outside the preview';page.reviewed=true;page.publish();page.publish();const r=http.expectOne('/api/invitations/occurrence/42/publish');expect(r.request.body.instructions).toBe('Review the agenda.');expect(r.request.body.previewToken).toBe('A'.repeat(64));expect(r.request.body.participantIds).toEqual([5]);r.flush({success:true,data:{invitationId:2,revision:1,published:1,alreadyPublished:0}});load();expect(page.preview()).toBeNull();expect(page.success()).toContain('No email was sent');
  });
  it('discards stale previews, retains draft input and requires another preview',()=>{
    load();preview();page.reviewed=true;page.publish();http.expectOne('/api/invitations/occurrence/42/publish').flush({message:'Preview changed.'},{status:409,statusText:'Conflict'});expect(page.preview()).toBeNull();expect(page.instructions).toBe('Review the agenda.');expect(page.reviewed).toBe(false);page.publish();http.expectNone('/api/invitations/occurrence/42/publish');
  });
  it('requires explicit reminder confirmation and respects server eligibility',()=>{
    load();page.askReminder();page.remind();http.expectNone('/api/invitations/occurrence/42/remind');page.refresh();load({...data,invitationId:2,canRemind:true});page.remind();http.expectNone('/api/invitations/occurrence/42/remind');page.askReminder();page.remind();const r=http.expectOne('/api/invitations/occurrence/42/remind');expect(r.request.body).toEqual({invitationId:2});r.flush({success:true,data:{published:0,skipped:1}});load();expect(page.success()).toContain('already reminded today');
  });
  it('clears people and preview after access loss and cancels obsolete meeting requests',()=>{
    load();preview();page.reviewed=true;page.publish();const old=http.expectOne('/api/invitations/occurrence/42/publish');params.next(convertToParamMap({id:'43'}));expect(old.cancelled).toBe(true);expect(page.preview()).toBeNull();expect(page.selected()).toEqual([]);load({...data,meetingOccurrenceId:43},43);page.refresh();http.expectOne('/api/invitations/occurrence/43').flush({message:'Unavailable'},{status:404,statusText:'Not found'});expect(page.page()).toBeNull();expect(page.instructions).toBe('');
  });
  it('requires reviewed automatic delivery and computes the due time from the published UTC start',()=>{
    load(published);page.minutesBefore=60;expect(page.reminderDue()).toBe('2028-02-01T02:30:00.000Z');page.scheduleAutomatic();http.expectNone('/api/invitations/occurrence/42/automatic-reminders');
    page.automaticReviewed=true;page.scheduleAutomatic();page.scheduleAutomatic();const r=http.expectOne('/api/invitations/occurrence/42/automatic-reminders');expect(r.request.body).toEqual({invitationId:2,minutesBefore:60,version:null});r.flush({success:true,data:reminder});load({...published,automaticReminders:[reminder]});expect(page.automaticReviewed).toBe(false);expect(page.currentReminder()?.state).toBe('Scheduled');
  });
  it('rejects invalid offsets and does not schedule for a read-only or finished revision',()=>{
    load(published);for(const minutes of [0,10081,1.5,NaN]){page.minutesBefore=minutes;page.automaticReviewed=true;expect(page.reminderDue()).toBeNull();page.scheduleAutomatic();}http.expectNone('/api/invitations/occurrence/42/automatic-reminders');
    page.refresh();load({...published,automaticReminders:[{...reminder,state:'Delivered'}]});expect(page.canSchedule()).toBe(false);page.scheduleAutomatic();http.expectNone('/api/invitations/occurrence/42/automatic-reminders');
  });
  it('uses the current schedule version and requires refresh after a worker or manager wins a race',()=>{
    load({...published,automaticReminders:[reminder]});page.minutesBefore=15;page.automaticReviewed=true;page.scheduleAutomatic();const r=http.expectOne('/api/invitations/occurrence/42/automatic-reminders');expect(r.request.body.version).toBe('201');
    r.flush({message:'Reminder changed.'},{status:409,statusText:'Conflict'});expect(page.reminderStale()).toBe(true);expect(page.automaticReviewed).toBe(false);page.automaticReviewed=true;page.scheduleAutomatic();http.expectNone('/api/invitations/occurrence/42/automatic-reminders');page.refresh();load({...published,automaticReminders:[{...reminder,version:'202'}]});expect(page.reminderStale()).toBe(false);
  });
  it('requires cancel confirmation, includes the retained version and allows cancelling older revisions',()=>{
    load({...published,invitationId:3,automaticReminders:[reminder]});page.cancelAutomatic();http.expectNone('/api/invitations/occurrence/42/automatic-reminders/9/cancel');page.askCancelAutomatic(reminder);page.cancelAutomatic();const r=http.expectOne('/api/invitations/occurrence/42/automatic-reminders/9/cancel');expect(r.request.body).toEqual({version:'201'});r.flush({success:true,data:{...reminder,state:'Cancelled'}});load({...published,automaticReminders:[{...reminder,state:'Cancelled'}]});expect(page.automaticCancel()).toBeNull();expect(page.canSchedule()).toBe(true);
  });
  it('removes reminder details and confirmation after access loss',()=>{
    load({...published,automaticReminders:[reminder]});page.askCancelAutomatic(reminder);page.cancelAutomatic();http.expectOne('/api/invitations/occurrence/42/automatic-reminders/9/cancel').flush({message:'Unavailable'},{status:403,statusText:'Forbidden'});fixture.detectChanges();expect(page.page()).toBeNull();expect(page.automaticCancel()).toBeNull();expect(page.currentReminder()).toBeNull();expect(fixture.nativeElement.querySelector('.automatic-reminders')).toBeNull();
  });
});
describe('Private meeting inbox',()=>{
  let fixture:ComponentFixture<Inbox>,page:Inbox,http:HttpTestingController;
  const load=(items=[message],nextBeforeId:number|null=null)=>{http.expectOne('/api/inbox').flush({success:true,data:{items,nextBeforeId}});fixture.detectChanges();};
  const open=(m=message)=>{page.open(m);http.expectOne('/api/inbox/'+m.id).flush({success:true,data:m});if(!m.readOn){http.expectOne('/api/inbox/'+m.id+'/read').flush({success:true,data:true});http.expectOne('/api/inbox/'+m.id).flush({success:true,data:{...m,readOn:'2026-11-06T09:05:00'}});}fixture.detectChanges();};
  beforeEach(()=>{TestBed.configureTestingModule({declarations:[Inbox,InvitationContent],imports:[CommonModule,FormsModule,RouterModule.forRoot([])],providers:[provideHttpClient(),provideHttpClientTesting()]});fixture=TestBed.createComponent(Inbox);page=fixture.componentInstance;http=TestBed.inject(HttpTestingController);fixture.detectChanges();});
  afterEach(()=>{fixture.destroy();http.verify({ignoreCancelled:true});});
  it('adds new messages on top when the unread count goes up, without closing the open message',()=>{
    load();open();const counts=TestBed.inject(WorkCounts);
    counts.values.set({openActions:0,overdueActions:0,unreadNotices:0,unreadInbox:0});fixture.detectChanges();http.expectNone('/api/inbox');
    counts.values.set({openActions:0,overdueActions:0,unreadNotices:0,unreadInbox:1});fixture.detectChanges();
    http.expectOne('/api/inbox').flush({success:true,data:{items:[{...message,id:8,kind:'Changed'},message],nextBeforeId:null}});fixture.detectChanges();
    expect(page.messages().map(m=>m.id)).toEqual([8,7]);expect(page.selected()?.id).toBe(7);expect(page.success()).toBe('1 new message.');
  });
  it('opening uses the actual read receipt and does not accept the invitation',()=>{
    load();expect(page.unread()).toBe(1);open();expect(page.unread()).toBe(0);expect(page.selected()?.response).toBe('Pending');expect(page.selected()?.readOn).toBe('2026-11-06T09:05:00');http.expectNone('/api/inbox/7/respond');
  });
  it('submits only the chosen response and concurrency version and prevents double submission',()=>{
    load();open();page.respond('Accepted');page.respond('Accepted');const r=http.expectOne('/api/inbox/7/respond');expect(r.request.body).toEqual({response:'Accepted',version:'101'});r.flush({success:true,data:{...message,response:'Accepted',version:'102',respondedOn:'2026-11-06T09:06:00'}});expect(page.selected()?.response).toBe('Accepted');expect(page.messages()[0].version).toBe('102');
  });
  it('keeps stale/cancelled invitations read-only and escapes message text',()=>{
    const m={...message,canRespond:false,kind:'Cancelled',note:'Venue unavailable',snapshot:{...snapshot,instructions:'<img src=x onerror=alert(1)>'}};
    load([m]);open(m);page.respond('Accepted');http.expectNone('/api/inbox/7/respond');expect(fixture.nativeElement.querySelector('img')).toBeNull();expect(fixture.nativeElement.textContent).toContain('<img src=x onerror=alert(1)>');expect(fixture.nativeElement.querySelector('.response-buttons')).toBeNull();
  });
  it('identifies an automatic reminder without changing the invitation response',()=>{
    const m={...message,kind:'Reminder',note:'Automatic reminder scheduled by a meeting manager.'};load([m]);open(m);expect(fixture.nativeElement.querySelector('.message-note').textContent).toContain('Automatic reminder');expect(page.selected()?.response).toBe('Pending');http.expectNone('/api/inbox/7/respond');
  });
  it('invalidates a conflicting response and requires reopening the message',()=>{
    load();open();page.respond('Tentative');http.expectOne('/api/inbox/7/respond').flush({message:'Response changed.'},{status:409,statusText:'Conflict'});expect(page.selected()).toBeNull();page.respond('Accepted');http.expectNone('/api/inbox/7/respond');
  });
  it('clears all personal messages when an opened message is no longer accessible',()=>{
    load();page.open(message);http.expectOne('/api/inbox/7').flush({message:'Not found.'},{status:404,statusText:'Not found'});fixture.detectChanges();expect(page.messages()).toEqual([]);expect(page.selected()).toBeNull();expect(fixture.nativeElement.textContent).not.toContain('Safety briefing');
  });
  it('paginates without duplicate messages and refresh removes stale content before requesting again',()=>{
    load([message],7);page.more();http.expectOne('/api/inbox?beforeId=7').flush({success:true,data:{items:[message,{...message,id:6}],nextBeforeId:null}});expect(page.messages().length).toBe(2);page.refresh();expect(page.messages()).toEqual([]);load([]);expect(page.nextBeforeId()).toBeNull();
  });
});
