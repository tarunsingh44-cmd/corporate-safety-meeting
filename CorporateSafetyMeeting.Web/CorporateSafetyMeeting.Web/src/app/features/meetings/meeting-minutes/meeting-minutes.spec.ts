import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { MinutesHistoryEntry, MinutesPage, MinutesRecord } from '../../../core/services/meeting-minutes.service';
import { MeetingMinutesPage } from './meeting-minutes';

describe('Minutes and decisions workflow', () => {
  let fixture: ComponentFixture<MeetingMinutesPage>, page: MeetingMinutesPage, http: HttpTestingController;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const item: MinutesRecord = { meetingMinutesId: 7, meetingOccurrenceId: 42, summary: 'Review safety findings', discussion: 'Inspection findings', decision: 'Arrange training', conclusion: null, preparedBy: 13, preparedByName: 'Asha Rao', preparedOn: '2026-11-06T09:00:00', approvedBy: null, approvedByName: null, approvedOn: null, createdOn: '2026-11-06T09:00:00', versionNo: 2, isFinal: 'N', version: '101' };
  const data: MinutesPage = { meetingOccurrenceId: 42, meetingCode: 'SAFE42', meetingTitle: 'Safety briefing', statusName: 'Completed', canManage: true, canEdit: true, canFinalize: true, canReopen: false, message: 'Review and approve saved minutes.', minutes: item };
  const entry: MinutesHistoryEntry = { auditId: 12, actionType: 'MinutesDraftUpdated', changedByName: 'Asha Rao', changedOn: '2026-11-06T09:00:00', remarks: null, revisionNo: 2 };
  const load = (value = data, id = 42) => { http.expectOne('/api/MeetingMinutes/occurrence/' + id).flush({ success: true, data: value }); fixture.detectChanges(); };
  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ id: '42' }));
    TestBed.configureTestingModule({ declarations: [MeetingMinutesPage], imports: [CommonModule, FormsModule, RouterModule.forRoot([])], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { paramMap: params } }] });
    fixture = TestBed.createComponent(MeetingMinutesPage); page = fixture.componentInstance; http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); http.verify({ ignoreCancelled: true }); });
  it('shows a published document as plain text with no editing or history controls for attendees', () => {
    load({ ...data, canManage: false, canEdit: false, canFinalize: false, minutes: { ...item, isFinal: 'Y', summary: '<img src=x onerror=alert(1)>' } });
    expect(fixture.nativeElement.querySelector('img')).toBeNull(); expect(fixture.nativeElement.textContent).toContain('<img src=x onerror=alert(1)>');
    page.open(); page.ask('finalize'); page.ask('reopen'); page.loadHistory(); page.openRevision(entry);
    expect(page.editing()).toBe(false); expect(page.confirmation()).toBeNull(); expect(fixture.nativeElement.textContent).not.toContain('Edit draft'); expect(fixture.nativeElement.textContent).not.toContain('View revision history');
  });
  it('shows an unpublished placeholder and does not invent private draft content', () => {
    load({ ...data, canManage: false, canEdit: false, canFinalize: false, minutes: null });
    expect(fixture.nativeElement.textContent).toContain('Minutes are not published yet'); expect(fixture.nativeElement.textContent).not.toContain(item.summary); expect(fixture.nativeElement.querySelector('.minutes-document')).toBeNull();
  });
  it('validates a new draft and posts only trimmed content once', () => {
    load({ ...data, minutes: null, canFinalize: false }); page.open(); page.save(); http.expectNone('/api/MeetingMinutes');
    page.form.summary = 'x'.repeat(20001); page.save(); http.expectNone('/api/MeetingMinutes');
    page.form.summary = '  Safety findings  '; page.save(); page.save();
    const r = http.expectOne('/api/MeetingMinutes'); expect(r.request.body).toEqual({ meetingOccurrenceId: 42, summary: 'Safety findings', discussion: null, decision: null, conclusion: null });
    r.flush({ success: true, message: 'Draft saved.' }); load(); expect(page.editing()).toBe(false); expect(page.success()).toBe('Draft saved.');
    page.refresh(); load(); expect(page.success()).toBe('');
  });
  it('keeps unsaved text separate from the saved record and preserves it after a conflict', () => {
    load(); page.open(); page.form.summary = 'Unsaved change'; expect(page.page()?.minutes?.summary).toBe(item.summary); page.save();
    const r = http.expectOne('/api/MeetingMinutes/7'); expect(r.request.method).toBe('PUT'); expect(r.request.body.version).toBe('101'); expect(r.request.body.approvedBy).toBeUndefined();
    r.flush({ message: 'Another revision was saved.' }, { status: 409, statusText: 'Conflict' });
    expect(page.form.summary).toBe('Unsaved change'); expect(page.stale()).toBe(true); page.save(); http.expectNone('/api/MeetingMinutes/7');
    page.close(); page.ask('finalize'); expect(page.confirmation()).toBeNull(); page.refresh(); load(); expect(page.stale()).toBe(false);
  });
  it('requires explicit review of the saved revision before approval and prevents double submission', () => {
    load(); page.open(); page.ask('finalize'); expect(page.confirmation()).toBeNull(); page.close();
    page.ask('finalize'); page.confirm(); http.expectNone('/api/MeetingMinutes/7/finalize'); page.reviewed = true; page.confirm(); page.confirm();
    const r = http.expectOne('/api/MeetingMinutes/7/finalize'); expect(r.request.body).toEqual({ version: '101' });
    r.flush({ success: true }); load({ ...data, canEdit: false, canFinalize: false, minutes: { ...item, isFinal: 'Y' } }); expect(page.confirmation()).toBeNull();
  });
  it('requires reopening permission and a reason and submits the current version', () => {
    load(); page.ask('reopen'); expect(page.confirmation()).toBeNull(); page.refresh();
    load({ ...data, canEdit: false, canFinalize: false, canReopen: true, minutes: { ...item, isFinal: 'Y' } });
    page.ask('reopen'); page.confirm(); http.expectNone('/api/MeetingMinutes/7/reopen'); page.reason = '  Correct the agreed deadline  '; page.confirm();
    const r = http.expectOne('/api/MeetingMinutes/7/reopen'); expect(r.request.body).toEqual({ version: '101', reason: 'Correct the agreed deadline' }); r.flush({ success: true }); load(); expect(page.reason).toBe('');
  });
  it('pages through history and displays the retained before and after snapshots', () => {
    load(); page.loadHistory(); http.expectOne('/api/MeetingMinutes/occurrence/42/history').flush({ success: true, data: { items: [entry], nextBeforeId: 12 } });
    page.loadHistory(true); http.expectOne('/api/MeetingMinutes/occurrence/42/history?beforeId=12').flush({ success: true, data: { items: [entry, { ...entry, auditId: 11, revisionNo: 1 }], nextBeforeId: null } });
    expect(page.history().length).toBe(2); page.openRevision(entry); http.expectOne('/api/MeetingMinutes/history/12').flush({ success: true, data: { event: entry, before: { ...item, summary: 'Original summary', versionNo: 1 }, after: item } });
    fixture.detectChanges(); expect(fixture.nativeElement.querySelector('.revision-view').textContent).toContain('Original summary'); expect(fixture.nativeElement.querySelector('.revision-view').textContent).toContain('read-only');
  });
  it('clears private content and cancels a simultaneous history request after access is revoked', () => {
    load(); page.loadHistory(); const history = http.expectOne('/api/MeetingMinutes/occurrence/42/history'); page.openRevision(entry);
    http.expectOne('/api/MeetingMinutes/history/12').flush({ message: 'Not found' }, { status: 404, statusText: 'Not found' });
    expect(history.cancelled).toBe(true); fixture.detectChanges(); expect(page.page()).toBeNull(); expect(page.history()).toEqual([]); expect(page.revision()).toBeNull(); expect(fixture.nativeElement.textContent).not.toContain(item.summary);
  });
  it('clears the editor and saved data after a write loses access', () => {
    load(); page.open(); page.form.summary = 'Private unsaved text'; page.save(); http.expectOne('/api/MeetingMinutes/7').flush({ message: 'Access changed' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges(); expect(page.form.summary).toBe(''); expect(page.page()).toBeNull(); expect(page.editing()).toBe(false); expect(fixture.nativeElement.textContent).not.toContain('Private unsaved text');
  });
  it('cancels writes and history when navigating to another meeting', () => {
    load(); page.loadHistory(); const history = http.expectOne('/api/MeetingMinutes/occurrence/42/history'); page.open(); page.save(); const write = http.expectOne('/api/MeetingMinutes/7');
    params.next(convertToParamMap({ id: '43' })); expect(write.cancelled).toBe(true); expect(history.cancelled).toBe(true); expect(page.page()).toBeNull(); expect(page.form.summary).toBe('');
    load({ ...data, meetingOccurrenceId: 43, minutes: null },43); expect(page.busy()).toBe(false); expect(page.page()?.meetingOccurrenceId).toBe(43);
  });
});
