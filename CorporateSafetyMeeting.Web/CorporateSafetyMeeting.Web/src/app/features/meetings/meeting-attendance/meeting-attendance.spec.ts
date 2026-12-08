import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AttendanceReview } from '../../../core/models/attendance-review.model';
import { MeetingAttendancePage } from './meeting-attendance';
import { RollCallPanel } from './roll-call-panel';

const endpoint = '/api/MeetingAttendance/review/';
const review: AttendanceReview = {
  meetingOccurrenceId: 42, meetingCode: 'SAFE-42', meetingTitle: 'Safety committee', statusName: 'Completed', canReviewAll: true,
  asOf: '2026-11-05T12:00:00Z', summary: { assigned: 2, recorded: 1, notRecorded: 1, openVisits: 0, needsReview: 0 },
  people: [
    { employeeId: 31, employeeName: 'Asha Rao', employeeCode: 'EMP31', employeeActive: true, roleName: 'Host', assignment: 'Assigned', isRequired: true, isYou: true, needsReview: false,
      records: [{ meetingAttendanceId: 3, employeeId: 31, attendanceStatusId: 111, statusName: 'Present', source: 'Room', joinTime: '2026-11-05T09:00:00', leaveTime: '2026-11-05T09:10:00', durationMinutes: 4,
        visits: [{ meetingAttendanceId: 3, joinedOn: '2026-11-05T09:00:00', leftOn: '2026-11-05T09:02:00', lastSeenOn: '2026-11-05T09:01:50', closeReason: 'Left', durationSeconds: 120 },
          { meetingAttendanceId: 3, joinedOn: '2026-11-05T09:08:00', leftOn: '2026-11-05T09:10:00', lastSeenOn: '2026-11-05T09:09:50', closeReason: 'MeetingEnded', durationSeconds: 120 }] }] },
    { employeeId: 33, employeeName: 'Daniel Thomas', employeeCode: 'EMP33', employeeActive: true, roleName: 'Participant', assignment: 'Assigned', isRequired: false, isYou: false, needsReview: false, records: [] }
  ]
};
describe('Meeting attendance review', () => {
  let fixture: ComponentFixture<MeetingAttendancePage>, page: MeetingAttendancePage, http: HttpTestingController;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const response = (data: AttendanceReview) => ({ success: true, data, message: '' });
  const load = (data = review, id = 42) => { http.expectOne(endpoint + id).flush(response(data)); fixture.detectChanges(); };
  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ id: '42' }));
    TestBed.configureTestingModule({ declarations: [MeetingAttendancePage], imports: [CommonModule, FormsModule, RollCallPanel, RouterModule.forRoot([])],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { paramMap: params } }] });
    fixture = TestBed.createComponent(MeetingAttendancePage); page = fixture.componentInstance; http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); http.verify({ ignoreCancelled: true }); });
  it('loads the occurrence-scoped read endpoint and displays recorded duration without counting time away', () => {
    expect(page.loading()).toBe(true); load();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Attendance review'); expect(text).toContain('4 min'); expect(text).toContain('2 visits');
    expect(text).toContain('No attendance recorded'); expect(text).toContain('2026-11-05 09:00:00');
    expect(page.loading()).toBe(false); expect(page.clock(null)).toBe('Not recorded');
  });
  it('shows the personal scope supplied by the API', () => {
    load({ ...review, canReviewAll: false, people: [review.people[0]], summary: { assigned: 1, recorded: 1, notRecorded: 0, openVisits: 0, needsReview: 0 } });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Your attendance'); expect(text).toContain('Your personal record'); expect(text).not.toContain('Daniel Thomas');
    expect(fixture.nativeElement.querySelectorAll('form').length).toBe(0);
  });
  it('filters by recording state and searches names or employee codes without manufacturing absence', () => {
    load(); page.filter.set('not-recorded'); expect(page.people().map(p => p.employeeId)).toEqual([33]);
    page.filter.set('recorded'); expect(page.people().map(p => p.employeeId)).toEqual([31]);
    page.filter.set('all'); page.search.set(' EMP33 '); expect(page.people().map(p => p.employeeId)).toEqual([33]);
    page.search.set('asha'); expect(page.people().map(p => p.employeeId)).toEqual([31]);
    page.search.set('missing'); fixture.detectChanges(); expect(fixture.nativeElement.textContent).toContain('No people match');
  });
  it('keeps duplicate manual records visible and labels missing duration distinctly from zero', () => {
    const person = { ...review.people[0], needsReview: true, assignment: 'Removed' as const, employeeActive: false,
      records: [0,1].map(index => ({ ...review.people[0].records[0], meetingAttendanceId: index + 5, source: 'Manual' as const, durationMinutes: index ? 0 : null, visits: [] })) };
    load({ ...review, people: [person], summary: { ...review.summary, needsReview: 1 } });
    page.filter.set('needs-review'); fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('multiple attendance records'); expect(text).toContain('Assignment removed'); expect(text).toContain('Inactive employee');
    expect(text).toContain('Under 1 min'); expect(text).toContain('Duration not recorded'); expect(text).toContain('Manually recorded');
    expect(fixture.nativeElement.querySelectorAll('details').length).toBe(2);
  });
  it('clears sensitive data if a refresh fails or access has been removed, and allows retry', () => {
    load(); page.refresh(); expect(page.review()?.people.length).toBe(2); // Still shown while reloading...
    http.expectOne(endpoint + 42).flush({ message: 'Denied.' }, { status: 404, statusText: 'Not found' }); fixture.detectChanges();
    expect(page.error()).toContain('access has changed'); expect(page.review()).toBeNull(); expect(fixture.nativeElement.textContent).not.toContain('Asha Rao'); // Cleared when the reload is refused.
    page.refresh(); load(); expect(page.error()).toBe(''); expect(page.review()?.people.length).toBe(2);
  });
  it('handles an unsuccessful envelope and empty attendance without a false success state', () => {
    http.expectOne(endpoint + 42).flush({ success: false, message: 'Review unavailable.', data: null }); fixture.detectChanges();
    expect(page.error()).toBe('Review unavailable.'); expect(page.review()).toBeNull();
    page.refresh(); load({ ...review, people: [], summary: { assigned: 0, recorded: 0, notRecorded: 0, openVisits: 0, needsReview: 0 } });
    expect(fixture.nativeElement.textContent).toContain('No attendance to review yet');
  });
  it('cancels earlier requests and clears filters when navigating to another meeting', () => {
    const stale = http.expectOne(endpoint + 42); page.search.set('previous'); page.filter.set('recorded');
    params.next(convertToParamMap({ id: '43' })); expect(stale.cancelled).toBe(true); expect(page.search()).toBe(''); expect(page.filter()).toBe('all');
    load({ ...review, meetingOccurrenceId: 43 }, 43); expect(page.review()?.meetingOccurrenceId).toBe(43);
    params.next(convertToParamMap({ id: '-1' })); expect(page.review()).toBeNull(); expect(page.loading()).toBe(false); expect(page.error()).toContain('Invalid meeting');
    http.expectNone(endpoint + '-1');
  });
  it('cancels reads on destruction and does not issue duplicate refreshes while loading', () => {
    page.refresh(); const pending = http.expectOne(endpoint + 42); fixture.destroy(); expect(pending.cancelled).toBe(true);
  });
  const correction = { id: 1, revision: 1, version: '123', state: 'Approved' as const, attendanceStatusId: 111, statusName: 'Present', durationMinutes: 4,
    reason: 'Confirmed two visits.', changedByName: 'Organizer', changedOn: '2026-11-05T12:00:00Z', sourceChanged: false };
  const editable = (): AttendanceReview => ({ ...review, canCorrect: true, maxDurationMinutes: 60, reviewedCount: 1, correctionMessage: 'Review the evidence.',
    correctionStatuses: [{ attendanceStatusId: 111, statusName: 'Present' }, { attendanceStatusId: 112, statusName: 'Absent' }],
    people: review.people.map((p,i) => ({ ...p, sourceToken: 'A'.repeat(64), correction: i === 0 ? { ...correction } : null })) });
  it('keeps reviewed status separate from original evidence and marks changed source evidence', () => {
    const data = editable(); data.people[0].correction!.sourceChanged = true; load(data);
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Original attendance evidence'); expect(text).toContain('Original attendance changed after approval');
    expect(text).toContain('2 visits'); page.filter.set('reviewed'); expect(page.people()).toEqual([]);
    page.filter.set('needs-review'); expect(page.people().length).toBe(1);
  });
  it('requires a reason, confirmation and valid duration before sending an outcome', () => {
    load(editable()); page.edit(page.review()!.people[0]); page.save(); expect(page.editError()).toContain('confirm your review');
    page.draft.reason = 'Confirmed'; page.draft.confirmed = true; page.draft.durationMinutes = 61; page.save();
    http.expectNone('/api/AttendanceCorrections/42/31');
    page.draft.durationMinutes = 4; page.save();
    const req = http.expectOne('/api/AttendanceCorrections/42/31'); expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ version: '123', sourceToken: 'A'.repeat(64), attendanceStatusId: 111, durationMinutes: 4, reason: 'Confirmed', confirmed: true });
    req.flush({ success: true, data: correction, message: 'Reviewed attendance saved.' }); load(editable());
    expect(page.editing()).toBeNull(); expect(page.saving()).toBe(false); expect(page.success()).toContain('saved');
  });
  it('clears confirmed minutes when choosing Absent and preserves unknown duration for Present', () => {
    load(editable()); page.edit(page.review()!.people[0]); page.draft.attendanceStatusId = 112; page.statusChanged();
    expect(page.draft.durationMinutes).toBeNull(); expect(page.hasDuration()).toBe(false);
    page.draft.attendanceStatusId = 111; page.statusChanged(); expect(page.hasDuration()).toBe(true); expect(page.draft.durationMinutes).toBeNull();
  });
  it('withdraws with a fresh reason and explicit confirmation without deleting original evidence', () => {
    load(editable()); page.edit(page.review()!.people[0], true); expect(page.draft.reason).toBe(''); expect(page.draft.confirmed).toBe(false);
    page.draft.reason = 'Recheck the evidence'; page.draft.confirmed = true; page.save();
    const req = http.expectOne('/api/AttendanceCorrections/42/31/withdraw'); expect(req.request.method).toBe('POST');
    req.flush({ success: true, data: { ...correction, state: 'Withdrawn' }, message: 'Outcome withdrawn.' }); load(editable());
    expect(page.review()!.people[0].records.length).toBe(1);
  });
  it('requires a refresh after conflict and clears private data after permission loss', () => {
    load(editable()); page.edit(page.review()!.people[0]); page.draft.reason = 'Checked'; page.draft.confirmed = true; page.save();
    http.expectOne('/api/AttendanceCorrections/42/31').flush({ message: 'Evidence changed.' }, { status: 409, statusText: 'Conflict' });
    expect(page.review()).toBeNull(); expect(page.editing()).toBeNull(); expect(page.error()).toContain('Refresh attendance');
    page.refresh(); load(editable()); page.edit(page.review()!.people[0]); page.draft.reason = 'Checked'; page.draft.confirmed = true; page.save();
    http.expectOne('/api/AttendanceCorrections/42/31').flush({}, { status: 403, statusText: 'Forbidden' }); expect(page.review()).toBeNull();
  });
  it('hides write controls from review-only users and does not begin edits without permission', () => {
    const data = editable(); data.canCorrect = false; load(data); page.edit(page.review()!.people[0]); expect(page.editing()).toBeNull();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')].map((b: any) => b.textContent.trim());
    expect(buttons).toContain('Review history'); expect(buttons).not.toContain('Withdraw outcome'); expect(buttons).not.toContain('Review again');
  });
  it('paginates history and cancels history and edits when the route changes', () => {
    load(editable()); const person = page.review()!.people[0]; page.showHistory(person);
    http.expectOne('/api/AttendanceCorrections/42/31/history').flush({ success: true, data: { items: [{ ...correction, id: 20 }], nextBeforeId: 20 } });
    page.showHistory(person, true); const pending = http.expectOne('/api/AttendanceCorrections/42/31/history?beforeId=20');
    pending.flush({ success: true, data: { items: [{ ...correction, id: 19 }], nextBeforeId: null } });
    expect(page.history()!.items.map(i => i.id)).toEqual([20,19]);
    page.edit(person); page.showHistory(person); const stale = http.expectOne('/api/AttendanceCorrections/42/31/history');
    params.next(convertToParamMap({ id: '43' })); expect(stale.cancelled).toBe(true); expect(page.history()).toBeNull(); expect(page.editing()).toBeNull(); load({ ...review, meetingOccurrenceId: 43 }, 43);
  });
  it('retains input on validation failure and prevents repeat submissions while saving', () => {
    load(editable()); page.edit(page.review()!.people[0]); page.draft.reason = 'Checked'; page.draft.confirmed = true; page.save(); page.save(); page.refresh();
    const req = http.expectOne('/api/AttendanceCorrections/42/31'); req.flush({ message: 'Invalid duration.' }, { status: 400, statusText: 'Bad request' });
    expect(page.draft.reason).toBe('Checked'); expect(page.editError()).toBe('Invalid duration.'); expect(page.saving()).toBe(false);
  });
});
