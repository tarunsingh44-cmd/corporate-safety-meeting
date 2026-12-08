import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AttendanceReview, AttendanceReviewPerson } from '../../../core/models/attendance-review.model';
import { RollCallPanel } from './roll-call-panel';

const person = (employeeId: number, extra: Partial<AttendanceReviewPerson> = {}): AttendanceReviewPerson => ({
  employeeId, employeeName: 'Person ' + employeeId, employeeCode: 'E' + employeeId, employeeActive: true, roleName: 'Participant',
  assignment: 'Assigned', isRequired: true, isYou: false, needsReview: false, records: [], correction: null, sourceToken: 'A'.repeat(64), ...extra,
});
const record = (source: 'Room' | 'Manual', statusName: string) => ({ meetingAttendanceId: 1, employeeId: 0, attendanceStatusId: 1, statusName, source,
  joinTime: null, leaveTime: null, durationMinutes: null, visits: [] });
const review = (extra: Partial<AttendanceReview> = {}): AttendanceReview => ({
  meetingOccurrenceId: 42, meetingCode: 'M42', meetingTitle: 'Toolbox talk', statusName: 'Active', canReviewAll: true, asOf: '2026-12-03T10:00:00Z',
  summary: { assigned: 4, recorded: 1, notRecorded: 3, openVisits: 1, needsReview: 0 },
  people: [person(1), person(2, { records: [record('Room', 'Present')] }), person(3, { records: [record('Manual', 'Late')] }),
    person(4, { assignment: 'Removed' })],
  canCorrect: false, maxDurationMinutes: 45,
  correctionStatuses: [{ attendanceStatusId: 111, statusName: 'Present' }, { attendanceStatusId: 112, statusName: 'Absent' },
    { attendanceStatusId: 114, statusName: 'Late' }, { attendanceStatusId: 115, statusName: 'Excused' }], ...extra,
});

describe('RollCallPanel', () => {
  let fixture: ComponentFixture<RollCallPanel>;
  let panel: RollCallPanel;
  let http: HttpTestingController;
  let saved: string[];

  function setup(mode: 'live' | 'review', data = review()) {
    TestBed.configureTestingModule({ imports: [RollCallPanel], providers: [provideHttpClient(), provideHttpClientTesting()] });
    fixture = TestBed.createComponent(RollCallPanel); panel = fixture.componentInstance;
    fixture.componentRef.setInput('review', data); fixture.componentRef.setInput('mode', mode);
    saved = []; panel.saved.subscribe(message => saved.push(message));
    http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  }
  afterEach(() => http.verify());

  it('takes a live roll call for assigned people, skipping people tracked by the online room', () => {
    setup('live');
    panel.start(); fixture.detectChanges();
    expect(panel.people().map(p => p.employeeId)).toEqual([1, 2, 3]);
    expect(panel.choosable().map(p => p.employeeId)).toEqual([1, 3]);
    expect(panel.marks()[3]).toBe('Late'); // Starts from what is already recorded.
    expect(fixture.nativeElement.textContent).toContain('Joined online');
    panel.markAll('Present'); panel.mark(3, 'Absent'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.count').textContent).toBe('2 of 2 marked');
    panel.save(); panel.save();
    const request = http.expectOne('/api/attendance/42/roll-call');
    expect(request.request.body).toEqual({ entries: [{ employeeId: 1, status: 'Present' }, { employeeId: 3, status: 'Absent' }] });
    request.flush({ success: true, message: '2 people recorded.', data: { marked: 2, joinedOnline: 0, alreadyClosed: 0, needsReview: 0 } });
    expect(saved).toEqual(['2 people recorded.']); expect(panel.open()).toBe(false);
  });

  it('keeps the marks and shows the reason when the server refuses', () => {
    setup('live');
    panel.start(); panel.markAll('Present'); panel.save();
    http.expectOne('/api/attendance/42/roll-call').flush({ message: 'Take a roll call while the meeting is in progress.' }, { status: 409, statusText: 'Conflict' });
    expect(panel.error()).toBe('Take a roll call while the meeting is in progress.'); expect(panel.open()).toBe(true); expect(panel.marked().length).toBe(2);
  });

  it('reviews everyone after the meeting with one reason, the whole-meeting duration and a confirmation', () => {
    setup('review', review({ statusName: 'Completed', canCorrect: true,
      people: [person(1, { correction: { id: 9, revision: 1, version: '77', state: 'Approved', attendanceStatusId: 112, statusName: 'Absent', durationMinutes: null, reason: 'x', changedByName: 'A', changedOn: '', sourceChanged: false } }),
        person(2, { records: [record('Room', 'Present')] })] }));
    panel.start();
    expect(panel.choosable().length).toBe(2); expect(panel.marks()[1]).toBe('Absent'); expect(panel.marks()[2]).toBe('Present');
    panel.save(); expect(panel.error()).toBe('Enter the reason and evidence, and confirm the outcomes.');
    panel.confirmed.set(true); panel.reason.set('  Signed sheet  '); panel.mark(1, 'Late'); panel.save();
    const request = http.expectOne('/api/attendance/42/review-many');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ reason: 'Signed sheet', confirmed: true, entries: [
      { employeeId: 1, version: '77', sourceToken: 'A'.repeat(64), attendanceStatusId: 114, durationMinutes: null },
      { employeeId: 2, version: null, sourceToken: 'A'.repeat(64), attendanceStatusId: 111, durationMinutes: 45 }] });
    request.flush({ success: true, message: 'Reviewed attendance saved for 2 people.', data: 2 });
    expect(saved).toEqual(['Reviewed attendance saved for 2 people.']);
  });
});
