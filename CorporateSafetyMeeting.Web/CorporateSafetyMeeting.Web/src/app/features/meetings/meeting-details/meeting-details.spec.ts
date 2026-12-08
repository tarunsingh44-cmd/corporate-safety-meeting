import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { MeetingDetails } from './meeting-details';
import { MeetingOccurrence } from '../../../core/models/meeting-occurrence.model';

const base = '/api/MeetingOccurrence';
const meeting: MeetingOccurrence = { meetingOccurrenceId: 42, meetingSeriesId: 5, meetingCode: 'SAFETY-42', meetingTitle: 'Safety committee',
  occurrenceDate: '2027-02-01', scheduledStartDateTime: '2027-02-01T10:00:00', scheduledEndDateTime: '2027-02-01T11:00:00',
  actualStartDateTime: null, actualEndDateTime: null, meetingStatusId: 82, statusName: 'Scheduled', physicalLocation: 'Room A',
  meetingLink: null, createdBy: 31, createdOn: '2026-11-01T09:00:00', allowedActions: ['start', 'reschedule', 'cancel'] };
const response = <T>(data: T, message = '') => ({ success: true, data, message });

describe('MeetingDetails lifecycle', () => {
  let fixture: ComponentFixture<MeetingDetails>; let component: MeetingDetails; let http: HttpTestingController;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  beforeEach(async () => {
    params = new BehaviorSubject(convertToParamMap({ id: '42' }));
    await TestBed.configureTestingModule({ declarations: [MeetingDetails], imports: [CommonModule, FormsModule, RouterModule.forRoot([])],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { paramMap: params.asObservable() } }]
    }).compileComponents();
    fixture = TestBed.createComponent(MeetingDetails); component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });
  function load(value = meeting, id = 42): void {
    http.expectOne(base + '/' + id).flush(response(value));
    http.expectOne(base + '/' + id + '/history').flush(response([])); fixture.detectChanges();
  }

  it('quietly picks up a host starting the meeting, and leaves the page alone otherwise', () => {
    load();
    const check = () => (component as unknown as { quietCheck(): void }).quietCheck();
    check(); http.expectOne(base + '/42').flush(response(meeting)); http.expectNone(base + '/42/history');
    expect(component.ready()).toBe(true);
    check(); http.expectOne(base + '/42').flush(response({ ...meeting, statusName: 'Active', allowedActions: ['end'] }));
    http.expectOne(base + '/42/history').flush(response([])); fixture.detectChanges();
    expect(component.meeting()?.statusName).toBe('Active'); expect(component.can('end')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Your meeting is in progress');
    component.openAction('end'); check(); http.expectNone(base + '/42');
    component.closeAction(); component.meeting.set({ ...meeting, statusName: 'Completed' }); check(); http.expectNone(base + '/42');
  });
  it('starts the meeting and goes straight into the room with one click', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    load(); component.startAndJoin(); component.startAndJoin();
    const start = http.expectOne(base + '/StartMeeting'); expect(start.request.body).toEqual({ meetingOccurrenceId: 42 });
    start.flush(response(null, 'Meeting started.'));
    expect(navigate).toHaveBeenCalledWith(['/meeting-room', 42], { queryParams: { join: 1 } });
  });
  it('stays on the page and explains when Start and join is refused', () => {
    load(); component.startAndJoin();
    http.expectOne(base + '/StartMeeting').flush({ message: 'This meeting can be started from 09:30.' }, { status: 409, statusText: 'Conflict' });
    expect(component.errorMessage()).toBe('This meeting can be started from 09:30.'); load();
  });
  it('loads the routed meeting and history, using server-provided action eligibility', () => {
    load(); expect(component.ready()).toBe(true); expect(component.can('start')).toBe(true); expect(component.can('end')).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Safety committee');
    component.openAction('end'); expect(component.action()).toBeNull();
    component.openAction('start'); expect(component.action()).toBe('start'); http.expectNone(base + '/StartMeeting');
  });
  it('requires explicit confirmation and prevents duplicate submissions, then reloads server state', () => {
    load(); component.openAction('start'); component.submit(); component.submit();
    const write = http.expectOne(base + '/StartMeeting'); expect(write.request.body).toEqual({ meetingOccurrenceId: 42 });
    component.closeAction(); expect(component.action()).toBe('start');
    write.flush(response(null, 'Meeting started.')); expect(component.action()).toBeNull();
    load({ ...meeting, statusName: 'Active', meetingStatusId: 83, actualStartDateTime: '2026-11-01T09:00:00', allowedActions: ['end'] });
    expect(component.can('end')).toBe(true); expect(component.can('start')).toBe(false); expect(component.successMessage()).toContain('started');
  });
  it('preserves local rescheduling clocks and sends explicit location clearing without an audit actor', () => {
    load(); component.openAction('reschedule'); expect(component.form.start).toBe('2027-02-01T10:00:00');
    component.form.start = '2027-02-02T10:30'; component.form.end = '2027-02-02T11:30'; component.form.location = '  ';
    component.submit(); const write = http.expectOne(base + '/RescheduleMeeting');
    expect(write.request.body).toEqual({ meetingOccurrenceId: 42, scheduledStartDateTime: '2027-02-02T10:30', scheduledEndDateTime: '2027-02-02T11:30', physicalLocation: null });
    write.flush(response(null)); load({ ...meeting, physicalLocation: null });
  });
  it('rejects empty/invalid cancellation reasons and sends a trimmed reason', () => {
    load(); component.openAction('cancel'); component.form.reason = '   '; component.submit();
    expect(component.formError()).toContain('cancellation reason'); http.expectNone(base + '/CancelMeeting');
    component.form.reason = 'x'.repeat(501); component.submit(); http.expectNone(base + '/CancelMeeting');
    component.form.reason = '  Venue unavailable  '; component.submit();
    const write = http.expectOne(base + '/CancelMeeting'); expect(write.request.body).toEqual({ meetingOccurrenceId: 42, cancellationReason: 'Venue unavailable' });
    write.flush(response(null)); load({ ...meeting, statusName: 'Cancelled', allowedActions: [], cancellationReason: 'Venue unavailable' });
    expect(fixture.nativeElement.textContent).toContain('Venue unavailable');
  });
  it('rejects reversed times, offset times and oversized locations before writing', () => {
    load(); component.openAction('reschedule'); component.form.end = component.form.start; component.submit();
    expect(component.formError()).toContain('end later'); component.form.end = '2027-02-02T11:00:00Z'; component.submit();
    http.expectNone(base + '/RescheduleMeeting'); component.form.end = '2027-02-02T11:00:00'; component.form.location = 'x'.repeat(301); component.submit();
    expect(component.formError()).toContain('300'); http.expectNone(base + '/RescheduleMeeting');
  });
  it('retains input after validation errors and refreshes eligibility on conflicts', () => {
    load(); component.openAction('cancel'); component.form.reason = 'My reason'; component.submit();
    http.expectOne(base + '/CancelMeeting').flush({ message: 'Cancellation is unavailable.' }, { status: 409, statusText: 'Conflict' });
    load({ ...meeting, statusName: 'Active', allowedActions: ['end'] });
    expect(component.form.reason).toBe('My reason'); expect(component.formError()).toBe('Cancellation is unavailable.');
    component.submit(); http.expectNone(base + '/CancelMeeting');
    component.closeAction(); expect(component.can('end')).toBe(true);
  });
  it('keeps a failed form editable for retry without pretending the action succeeded', () => {
    load(); component.openAction('cancel'); component.form.reason = 'Original reason'; component.submit();
    http.expectOne(base + '/CancelMeeting').flush({ message: 'Try again.' }, { status: 500, statusText: 'Server Error' });
    expect(component.form.reason).toBe('Original reason'); expect(component.formError()).toBe('Try again.'); expect(component.successMessage()).toBe('');
    expect(component.saving()).toBe(false);
  });
  it('blocks further actions if refresh after a successful mutation fails', () => {
    load(); component.openAction('start'); component.submit(); http.expectOne(base + '/StartMeeting').flush(response(null, 'Started.'));
    const pending = http.match(request => request.method === 'GET');
    pending[0].flush({ message: 'Reload failed.' }, { status: 503, statusText: 'Unavailable' });
    expect(component.ready()).toBe(false); expect(component.can('start')).toBe(false); expect(component.successMessage()).toBe('Started.');
    component.refresh(); load({ ...meeting, statusName: 'Active', allowedActions: ['end'] }); expect(component.can('end')).toBe(true);
  });
  it('does not show mutation controls when the API has not supplied action eligibility', () => {
    load({ ...meeting, allowedActions: undefined });
    component.openAction('start'); expect(component.action()).toBeNull(); expect(component.can('start')).toBe(false);
  });
  it('cancels stale reads on route changes and does not apply a previous meeting response', () => {
    const previous = http.match(() => true); params.next(convertToParamMap({ id: '43' }));
    expect(previous.every(request => request.cancelled)).toBe(true); load({ ...meeting, meetingOccurrenceId: 43 }, 43);
    expect(component.meeting()?.meetingOccurrenceId).toBe(43);
    params.next(convertToParamMap({ id: '-1' })); expect(component.meeting()).toBeNull(); expect(component.ready()).toBe(false);
    http.expectNone(base + '/-1');
  });
  it('shows actual clocks without browser timezone conversion', () => {
    load(); expect(component.clock('2026-11-01T09:37:15.123')).toBe('2026-11-01 09:37:15'); expect(component.clock(null)).toBe('Not recorded');
  });
});
