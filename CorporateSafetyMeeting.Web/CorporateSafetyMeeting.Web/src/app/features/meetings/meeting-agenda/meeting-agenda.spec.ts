import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AgendaItem, AgendaPage } from '../../../core/services/meeting-agenda.service';
import { MeetingAgendaPage } from './meeting-agenda';

describe('Meeting agenda workflow', () => {
  let fixture: ComponentFixture<MeetingAgendaPage>, page: MeetingAgendaPage, http: HttpTestingController;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const item: AgendaItem = { meetingAgendaId: 1, meetingOccurrenceId: 42, sequenceNo: 1, agendaTitle: 'Safety observations', agendaDescription: 'Review the latest findings.', presenterEmployeeId: 13, estimatedMinutes: 20, remarks: 'Bring notes', version: '101', agendaStatusId: 151, statusName: 'Pending', statusActive: true, presenterName: 'Mira Patel', presenterCode: 'EMP13', presenterActive: true, isDeleted: 'N', deleteReason: null, deletedOn: null, createdOn: '2026-11-06T09:00:00', modifiedOn: null };
  const second: AgendaItem = { ...item, meetingAgendaId: 2, sequenceNo: 2, agendaTitle: 'Training needs', estimatedMinutes: 50, version: '102' };
  const data: AgendaPage = { meetingOccurrenceId: 42, meetingCode: 'SAFE42', meetingTitle: 'Safety briefing', statusName: 'Scheduled', canEdit: true, canProgress:false,progressMessage:'Discussion progress is available after Start.',progressActions:{},canViewRemoved: true, readOnlyReason: null, scheduledMinutes: 60, items: [item,second], presenters: [{ employeeId: 13, employeeName: 'Mira Patel', employeeCode: 'EMP13' }] };
  const load = (value = data, id = 42) => { http.expectOne('/api/MeetingAgenda/occurrence/' + id).flush({ success: true, data: value }); fixture.detectChanges(); };
  const active={...data,statusName:'Active',canEdit:false,canProgress:true,progressMessage:'Track discussion progress.',progressActions:{1:['start','skip','defer'],2:['start','skip','defer']}};
  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ id: '42' }));
    TestBed.configureTestingModule({ declarations: [MeetingAgendaPage], imports: [CommonModule, FormsModule, RouterModule.forRoot([])], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { paramMap: params } }] });
    fixture = TestBed.createComponent(MeetingAgendaPage); page = fixture.componentInstance; http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); http.verify({ ignoreCancelled: true }); });
  it('shows the ordered plan, presenter and total estimate with an overrun warning', () => {
    load(); expect(page.minutes()).toBe(70); expect(fixture.nativeElement.textContent).toContain('exceeds the meeting time by 10 minutes'); expect(fixture.nativeElement.textContent).toContain('Mira Patel');
    page.search.set('training'); expect(page.visible().map(i => i.meetingAgendaId)).toEqual([2]); expect(page.canReorder()).toBe(false); page.move(second,-1); http.expectNone('/api/MeetingAgenda/occurrence/42/reorder');
  });
  it('does not infer zero estimates for unestimated topics or include removed time in totals', () => {
    load({ ...data, items: [item,{ ...second, estimatedMinutes: null },{ ...second, meetingAgendaId: 3, isDeleted: 'Y', estimatedMinutes: 300 }] });
    expect(page.minutes()).toBe(20); expect(page.unestimated()).toBe(1); expect(page.removed().length).toBe(1); expect(fixture.nativeElement.textContent).toContain('no time estimate');
  });
  it('keeps participants and started meetings read-only even if handlers are invoked', () => {
    load({ ...data, canEdit: false, canViewRemoved: false, readOnlyReason: 'You can read this agenda.', presenters: [] });
    page.open(); page.ask(item,false); page.move(item,1); page.save();
    expect(page.editing()).toBe(false); expect(page.confirmation()).toBeNull(); expect(fixture.nativeElement.textContent).not.toContain('Add topic'); expect(fixture.nativeElement.textContent).not.toContain('Edit topic');
  });
  it('saves a new topic once and refreshes from the server', () => {
    load(); page.open(); expect(page.form.sequenceNo).toBe(3); page.form.agendaTitle = '  Emergency preparation  '; page.form.estimatedMinutes = 1.5; page.save(); http.expectNone('/api/MeetingAgenda');
    page.form.estimatedMinutes = 10; page.save(); page.save(); const r = http.expectOne('/api/MeetingAgenda');
    expect(r.request.body.agendaTitle).toBe('Emergency preparation'); expect(r.request.body.meetingOccurrenceId).toBe(42); expect(r.request.body.createdBy).toBeUndefined();
    r.flush({ success: true, message: 'Agenda item added.' }); load(); expect(page.editing()).toBe(false); expect(page.success()).toContain('added');
  });
  it('sends item versions, retains the conflicting draft and requires a refresh before retrying', () => {
    load(); page.open(item); page.form.agendaTitle = 'Unsaved change'; page.save();
    const r = http.expectOne('/api/MeetingAgenda/1'); expect(r.request.method).toBe('PUT'); expect(r.request.body.version).toBe('101');
    r.flush({ message: 'The agenda changed. Refresh.' }, { status: 409, statusText: 'Conflict' });
    expect(page.form.agendaTitle).toBe('Unsaved change'); expect(page.stale()).toBe(true); expect(page.canEdit()).toBe(false); page.save(); http.expectNone('/api/MeetingAgenda/1');
    page.cancel(); page.refresh(); load(); expect(page.canEdit()).toBe(true);
  });
  it('reorders using the complete versioned snapshot and waits for the server before changing the display', () => {
    load(); page.move(second,-1); page.move(second,-1);
    const r = http.expectOne('/api/MeetingAgenda/occurrence/42/reorder'); expect(r.request.body.items).toEqual([{ meetingAgendaId: 2, version: '102' },{ meetingAgendaId: 1, version: '101' }]);
    expect(page.active()[0].meetingAgendaId).toBe(1); r.flush({ success: true }); load({ ...data, items: [{ ...second, sequenceNo: 1 },{ ...item, sequenceNo: 2 }] }); expect(page.active()[0].meetingAgendaId).toBe(2);
  });
  it('requires removal confirmation and a reason; restores the original item through its own endpoint', () => {
    load(); page.ask(item,false); page.confirm(); http.expectNone('/api/MeetingAgenda/1'); page.reason = '  Covered elsewhere  '; page.confirm();
    const r = http.expectOne('/api/MeetingAgenda/1'); expect(r.request.method).toBe('DELETE'); expect(r.request.body).toEqual({ version: '101', reason: 'Covered elsewhere' });
    const removed = { ...item, isDeleted: 'Y' as const, version: '103' }; r.flush({ success: true }); load({ ...data, items: [removed,second] });
    page.view.set('removed'); page.ask(removed,true); page.confirm(); http.expectOne('/api/MeetingAgenda/1/restore').flush({ success: true }); load(); expect(page.view()).toBe('active');
  });
  it('clears saved data when access is revoked', () => {
    load(); page.open(item); page.save(); http.expectOne('/api/MeetingAgenda/1').flush({ message: 'Meeting resource not found.' }, { status: 404, statusText: 'Not found' });
    fixture.detectChanges(); expect(page.page()).toBeNull(); expect(page.editing()).toBe(false); expect(fixture.nativeElement.textContent).not.toContain('Safety observations');
  });
  it('cancels obsolete requests when changing meetings and does not leak the previous agenda', () => {
    load(); page.open(item); page.save(); const old = http.expectOne('/api/MeetingAgenda/1'); params.next(convertToParamMap({ id: '43' }));
    expect(old.cancelled).toBe(true); expect(page.page()).toBeNull(); expect(page.form.agendaTitle).toBe(''); load({ ...data, meetingOccurrenceId: 43, items: [] },43); expect(page.page()?.meetingOccurrenceId).toBe(43); expect(page.busy()).toBe(false);
  });
  it('requires explicit progress confirmation and sends only the item version, action and note',()=>{
    load(active);page.confirmProgress();http.expectNone('/api/MeetingAgenda/1/progress');page.askProgress(item,'start');page.progressNote='  Begin observations.  ';page.confirmProgress();page.confirmProgress();
    const r=http.expectOne('/api/MeetingAgenda/1/progress');expect(r.request.body).toEqual({version:'101',action:'start',note:'Begin observations.'});r.flush({success:true});load({...active,items:[{...item,statusName:'In Progress'},second],progressActions:{1:['complete','skip','defer'],2:['skip','defer']}});expect(page.progressConfirmation()).toBeNull();expect(page.discussing()).toBe('Safety observations');page.askProgress(second,'start');expect(page.progressConfirmation()).toBeNull();
  });
  it('requires a reason for skip/defer/reopen and retains it after a concurrent status change',()=>{
    load(active);page.askProgress(item,'defer');page.confirmProgress();http.expectNone('/api/MeetingAgenda/1/progress');page.progressNote='Wait for inspection results.';page.confirmProgress();http.expectOne('/api/MeetingAgenda/1/progress').flush({message:'The agenda changed.'},{status:409,statusText:'Conflict'});expect(page.progressNote).toBe('Wait for inspection results.');expect(page.stale()).toBe(true);page.confirmProgress();http.expectNone('/api/MeetingAgenda/1/progress');page.cancel();page.refresh();load(active);expect(page.progressNote).toBe('');expect(page.actions(item)).toContain('start');
  });
  it('does not infer progress permission from item status, presenter or an action list',()=>{
    load({...active,canProgress:false});page.askProgress(item,'start');page.confirmProgress();http.expectNone('/api/MeetingAgenda/1/progress');expect(page.progressConfirmation()).toBeNull();expect(fixture.nativeElement.textContent).not.toContain('Start topic');expect(fixture.nativeElement.textContent).toContain('Discussion history');
  });
  it('counts only completed active topics and preserves unfinished status after End',()=>{
    load({...active,statusName:'Completed',canProgress:false,items:[{...item,statusName:'In Progress'},{...second,statusName:'Skipped'},{...second,meetingAgendaId:3,statusName:'Completed'},{...second,meetingAgendaId:4,statusName:'Completed',isDeleted:'Y'}]});expect(page.completed()).toBe(1);expect(fixture.nativeElement.textContent).toContain('1 / 3 completed');expect(fixture.nativeElement.textContent).toContain('Left in progress');expect(page.actions(item)).toEqual([]);
  });
  it('loads discussion history in disjoint pages and escapes shared notes',()=>{
    load(active);page.openHistory(item);const event={auditId:31,actionType:'AgendaDiscussionDeferred',changedByName:'Mira Patel',changedOn:'2026-11-06T10:00:00',fromStatus:'Pending',toStatus:'Deferred',note:'<img src=x onerror=alert(1)>'};http.expectOne('/api/MeetingAgenda/1/progress-history').flush({success:true,data:{items:[event],nextBeforeId:31}});fixture.detectChanges();expect(fixture.nativeElement.querySelector('img')).toBeNull();expect(fixture.nativeElement.textContent).toContain('<img src=x onerror=alert(1)>');page.moreHistory();http.expectOne('/api/MeetingAgenda/1/progress-history?beforeId=31').flush({success:true,data:{items:[event,{...event,auditId:30}],nextBeforeId:null}});expect(page.historyEvents().map(e=>e.auditId)).toEqual([31,30]);page.closeHistory();expect(page.historyEvents()).toEqual([]);
  });
  it('clears agenda and progress history on access loss',()=>{
    load(active);page.openHistory(item);http.expectOne('/api/MeetingAgenda/1/progress-history').flush({message:'No access'},{status:404,statusText:'Not found'});fixture.detectChanges();expect(page.page()).toBeNull();expect(page.historyItem()).toBeNull();expect(fixture.nativeElement.textContent).not.toContain('Safety observations');
  });
  it('cancels progress/history requests and clears notes when switching meetings',()=>{
    load(active);page.openHistory(item);const previousHistory=http.expectOne('/api/MeetingAgenda/1/progress-history');page.askProgress(item,'skip');page.progressNote='Covered elsewhere.';page.confirmProgress();const previousWrite=http.expectOne('/api/MeetingAgenda/1/progress');params.next(convertToParamMap({id:'43'}));expect(previousHistory.cancelled).toBe(true);expect(previousWrite.cancelled).toBe(true);expect(page.historyEvents()).toEqual([]);expect(page.progressNote).toBe('');expect(page.progressConfirmation()).toBeNull();load({...active,meetingOccurrenceId:43,items:[]},43);
  });
});
