import { SetupTabs } from '../setup-tabs';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/services/auth.service';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { MeetingRecurrencePage } from './meeting-recurrence';
import { MeetingRecurrence } from '../../../core/models/meeting-recurrence.model';

const base = environment.apiUrl;
const series = { meetingSeriesId: 5, meetingCodePrefix: 'CSM', title: 'Safety committee', meetingTypeId: 21,
  meetingModeId: 11, isRecurring: 'Y', isActive: 'Y' };
const schedule = { meetingScheduleId: 4, meetingSeriesId: 5, meetingTitle: series.title, startDate: '2026-11-02',
  startTime: '10:00:00', endTime: '11:00:00', timeZone: 'Asia/Kolkata', physicalLocation: null, onlineMeetingEnabled: 'Y', isActive: 'Y', createdOn: '' };
const recurrence: MeetingRecurrence = { meetingRecurrenceId: 42, meetingSeriesId: 5, recurrenceFrequencyId: 72,
  frequencyName: 'Weekly', repeatInterval: 2, daysOfWeek: 'Monday,Friday', dayOfMonth: null, monthOfYear: null,
  recurrenceEndType: 'Occurrences', endDate: null, totalOccurrences: 3, createdOn: '' };
const frequencies = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'].map((frequencyName, i) => ({ recurrenceFrequencyId: 71 + i, frequencyName }));
const employee = { employeeId: 31, employeeName: 'Test employee', employeeCode: 'EMP31' };
const occurrence = { meetingOccurrenceId: 9, meetingSeriesId: 5, meetingCode: 'CSM-000009', occurrenceDate: '2026-11-02',
  scheduledStartDateTime: '2026-11-02T10:00:00', scheduledEndDateTime: '2026-11-02T11:00:00', statusName: 'Scheduled' };
const response = <T>(data: T) => ({ success: true, message: '', data, errors: null, timestamp: '2026-10-31T09:00:00Z' });

describe('MeetingRecurrencePage', () => {
  let fixture: ComponentFixture<MeetingRecurrencePage>;
  let component: MeetingRecurrencePage;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [MeetingRecurrencePage], imports: [SetupTabs, CommonModule, FormsModule, RouterModule.forRoot([])],
      providers: [{ provide: AuthService, useValue: { user: signal({ employeeId: 31, employeeName: 'Test employee', employeeCode: 'EMP31' }) } }, provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();
    fixture = TestBed.createComponent(MeetingRecurrencePage);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });

  function load(overrides: Record<string, unknown[]> = {}): void {
    const defaults: Record<string, unknown[]> = {
      MeetingSeries: [series], MeetingSchedule: [schedule], MeetingRecurrence: [], MeetingOccurrence: [],
      MeetingType: [{ meetingTypeId: 21, isRecurringAllowed: 'Y', isDeleted: 'N' }],
      'MeetingLookup/recurrence-frequencies': frequencies, 'MeetingLookup/employees': [employee]
    };
    for (const [path, data] of Object.entries({ ...defaults, ...overrides })) http.expectOne(`${base}/${path}`).flush(response(data));
    fixture.detectChanges();
  }
  function editor(): void {
    component.selectSeries(5);
    component.openEditor();
    component.form.recurrenceFrequencyId = 72;
    component.form.days = ['Monday', 'Friday'];
    component.form.repeatInterval = 2;
    component.form.totalOccurrences = 3;
  }
  function expectGeneration() {
    return http.expectOne(request => request.url === `${base}/MeetingOccurrence/generate/5`);
  }

  it('renders named choices, saved rules and clocks without converting their timezone', async () => {
    load({ MeetingRecurrence: [recurrence], MeetingOccurrence: [occurrence] });
    component.selectSeries(5);
    fixture.detectChanges();
    await fixture.whenStable();
    const html: HTMLElement = fixture.nativeElement;
    expect(html.querySelector('#recurrence-series')!.textContent).toContain('Safety committee (CSM)');
    expect((html.querySelector('#generation-employee') as HTMLInputElement).value).toBe('Test employee');
    expect((html.querySelector('#generation-employee') as HTMLInputElement).readOnly).toBe(true);
    expect(html.querySelector('tbody')!.textContent).toContain('2026-11-02 10:00:00');
    expect(html.querySelector('.rule-row')!.textContent).toContain('Monday, Friday');
    expect(component.scheduleId()).toBe(4);
    expect(component.createdBy).toBe(31);
  });

  it('creates a weekly rule with the selected frequency ID, then reloads persisted data', async () => {
    load(); editor(); fixture.detectChanges(); await fixture.whenStable();
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const request = http.expectOne(`${base}/MeetingRecurrence`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ meetingSeriesId: 5, recurrenceFrequencyId: 72, repeatInterval: 2,
      daysOfWeek: 'Monday,Friday', dayOfMonth: null, monthOfYear: null, recurrenceEndType: 'Occurrences', endDate: null, totalOccurrences: 3 });
    component.save();
    http.expectNone(`${base}/MeetingRecurrence`);
    request.flush(response(recurrence));
    expect(component.editing()).toBe(false);
    expect(component.ready()).toBe(true); expect(component.loading()).toBe(true); // The page stays on screen while it reloads.
    load({ MeetingRecurrence: [recurrence] });
    expect(component.seriesRecurrences()[0].meetingRecurrenceId).toBe(42);
    expect(component.successMessage()).toContain('Recurrence saved');
  });

  it('edits saved fields and handles an update response with no data', () => {
    load({ MeetingRecurrence: [recurrence] }); component.selectSeries(5); component.openEditor(recurrence);
    expect(component.form.days).toEqual(['Monday', 'Friday']);
    component.form.repeatInterval = 3;
    component.save();
    const request = http.expectOne(`${base}/MeetingRecurrence/42`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body.repeatInterval).toBe(3);
    request.flush(response(null));
    load({ MeetingRecurrence: [{ ...recurrence, repeatInterval: 3 }] });
    expect(component.seriesRecurrences()[0].repeatInterval).toBe(3);
  });

  for (const [name, changes, message] of [
    ['missing frequency', { recurrenceFrequencyId: null }, 'frequency'],
    ['zero interval', { repeatInterval: 0 }, 'Repeat interval'],
    ['fractional interval', { repeatInterval: 1.5 }, 'whole number'],
    ['large interval', { repeatInterval: 1001 }, '1000'],
    ['missing weekdays', { days: [] }, 'weekday'],
    ['zero count', { totalOccurrences: 0 }, 'Occurrence count'],
    ['excessive count', { totalOccurrences: 1001 }, '1000'],
    ['invalid month day', { recurrenceFrequencyId: 73, dayOfMonth: 32 }, 'Day of month'],
    ['invalid end type', { recurrenceEndType: '' }, 'ends'],
    ['invalid date', { recurrenceEndType: 'Date', endDate: '2026-02-30' }, 'valid end date'],
    ['earlier date', { recurrenceEndType: 'Date', endDate: '2026-11-01' }, 'before']
  ] as const) {
    it(`blocks ${name} before sending a request`, () => {
      load(); editor(); Object.assign(component.form, changes); component.save();
      expect(component.formError()).toContain(message);
      expect(component.editing()).toBe(true);
      http.expectNone(`${base}/MeetingRecurrence`);
    });
  }

  it('clears irrelevant frequency fields and sends an inclusive date without UTC conversion', () => {
    load(); editor(); component.form.recurrenceFrequencyId = 74; component.changeFrequency();
    expect(component.form.days).toEqual([]);
    component.form.dayOfMonth = 31;
    component.form.recurrenceEndType = 'Date'; component.changeEndType(); component.form.endDate = '2027-12-31';
    component.save();
    const request = http.expectOne(`${base}/MeetingRecurrence`);
    expect(request.request.body).toMatchObject({ recurrenceFrequencyId: 74, dayOfMonth: 31, daysOfWeek: null,
      monthOfYear: null, endDate: '2027-12-31', totalOccurrences: null });
    request.flush({ success: false, message: 'Rejected', data: null });
  });

  it('sends Never without stale count/date fields and explains the one-year horizon', async () => {
    load(); editor(); component.form.recurrenceEndType = 'Never'; component.changeEndType();
    fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('there are always 12 months of meetings ahead');
    component.save();
    const request = http.expectOne(`${base}/MeetingRecurrence`);
    expect(request.request.body).toMatchObject({ recurrenceEndType: 'Never', totalOccurrences: null, endDate: null });
    request.flush({ success: false, message: 'Rejected', data: null });
  });

  it('retains input on validation/conflict errors and can retry', () => {
    load(); editor(); component.save();
    http.expectOne(`${base}/MeetingRecurrence`).flush({ message: 'Conflict', errors: ['This series already has a recurrence.'] }, { status: 409, statusText: 'Conflict' });
    expect(component.formError()).toContain('already has');
    expect(component.form.days).toEqual(['Monday', 'Friday']);
    expect(component.busy()).toBe(false);
    component.save();
    http.expectOne(`${base}/MeetingRecurrence`).flush({ errors: { RepeatInterval: ['Invalid interval.'] } }, { status: 400, statusText: 'Bad Request' });
    expect(component.formError()).toBe('Invalid interval.');
  });

  it('requires explicit schedule selection when several active schedules belong to a series', () => {
    load({ MeetingRecurrence: [recurrence], MeetingSchedule: [schedule, { ...schedule, meetingScheduleId: 8 }, { ...schedule, meetingSeriesId: 99, meetingScheduleId: 10 }] });
    component.selectSeries(5); component.createdBy = 31;
    expect(component.seriesSchedules().length).toBe(2);
    expect(component.scheduleId()).toBeNull();
    component.generate(); expect(component.actionError()).toContain('Select an active schedule');
    component.scheduleId.set(10); component.generate(); expect(component.actionError()).toContain('Select an active schedule');
    component.scheduleId.set(8); component.generate();
    const request = expectGeneration();
    expect(request.request.params.get('meetingScheduleId')).toBe('8');
    expect(request.request.params.get('createdBy')).toBe('31');
    expect(request.request.method).toBe('POST'); expect(request.request.body).toBeNull();
    request.flush(response(3)); load({ MeetingRecurrence: [recurrence], MeetingOccurrence: [occurrence] });
    expect(component.successMessage()).toContain('3 new occurrences');
    expect(component.seriesOccurrences()).toHaveLength(1);
  });

  it('requires an employee and prevents generation or context switches while editing', () => {
    load({ MeetingRecurrence: [recurrence] }); component.selectSeries(5); component.createdBy = null; component.generate();
    expect(component.actionError()).toContain('employee');
    component.createdBy = 31; component.openEditor(recurrence); component.generate();
    expect(component.actionError()).toContain('Save or cancel');
    component.selectSeries(null); component.refresh();
    expect(component.seriesId()).toBe(5);
    http.expectNone(request => request.method === 'POST');
  });

  it('generates a one-off meeting without recurrence and handles zero on repetition', () => {
    const once = { ...series, isRecurring: 'N' };
    load({ MeetingSeries: [once] }); component.selectSeries(5); component.createdBy = 31;
    component.openEditor(); expect(component.editing()).toBe(false);
    component.generate(); component.generate();
    expectGeneration().flush(response(1));
    load({ MeetingSeries: [once], MeetingOccurrence: [occurrence] });
    expect(component.successMessage()).toContain('1 new occurrence generated');
    component.generate(); expectGeneration().flush(response(0));
    load({ MeetingSeries: [once], MeetingOccurrence: [occurrence] });
    expect(component.successMessage()).toContain('No new occurrences');
  });

  it('shows generation failures without losing the selected schedule or employee', () => {
    load({ MeetingRecurrence: [recurrence] }); component.selectSeries(5); component.createdBy = 31; component.generate();
    expectGeneration().flush({ message: 'The scheduled time is ambiguous because of daylight saving.' }, { status: 400, statusText: 'Bad Request' });
    expect(component.actionError()).toContain('daylight saving');
    expect(component.scheduleId()).toBe(4); expect(component.createdBy).toBe(31); expect(component.busy()).toBe(false);
  });

  it('blocks duplicate configurations, confirms removal and retains existing occurrences', () => {
    load({ MeetingRecurrence: [recurrence, { ...recurrence, meetingRecurrenceId: 43 }], MeetingOccurrence: [occurrence] });
    component.selectSeries(5); component.createdBy = 31; component.generate();
    expect(component.actionError()).toContain('exactly one');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    component.remove(recurrence); http.expectNone(`${base}/MeetingRecurrence/42`);
    confirm.mockReturnValue(true); component.remove(recurrence);
    const request = http.expectOne(`${base}/MeetingRecurrence/42`); expect(request.request.method).toBe('DELETE');
    request.flush(response(null));
    load({ MeetingRecurrence: [{ ...recurrence, meetingRecurrenceId: 43 }], MeetingOccurrence: [occurrence] });
    expect(component.seriesOccurrences()).toHaveLength(1); expect(component.successMessage()).toContain('kept');
  });

  it('blocks editing/generation when the type no longer allows recurrence', () => {
    load({ MeetingType: [{ meetingTypeId: 21, isRecurringAllowed: 'N', isDeleted: 'N' }] });
    component.selectSeries(5); component.openEditor(); component.createdBy = 31; component.generate();
    expect(component.editing()).toBe(false); expect(component.actionError()).toContain('does not allow');
  });

  it('requires replacement of a retired frequency without silently picking another', () => {
    const retired = { ...recurrence, recurrenceFrequencyId: 99 };
    load({ MeetingRecurrence: [retired] }); component.selectSeries(5); component.openEditor(retired); component.save();
    expect(component.form.recurrenceFrequencyId).toBe(99); expect(component.formError()).toContain('available recurrence frequency');
  });

  it('fails closed on lookup failure and allows a complete refresh retry', () => {
    const pending = http.match(() => true);
    pending.find(item => item.request.url.endsWith('/employees'))!.flush('Unavailable', { status: 503, statusText: 'Service Unavailable' });
    expect(component.ready()).toBe(false); expect(component.loadError()).toContain('Unable to load');
    component.generate(); http.expectNone(request => request.method === 'POST');
    component.refresh(); load(); expect(component.ready()).toBe(true); expect(component.loadError()).toBe('');
  });

  it('does not permit another mutation if reloading after a successful save fails', () => {
    load(); editor(); component.save(); http.expectOne(`${base}/MeetingRecurrence`).flush(response(recurrence));
    const pending = http.match(() => true);
    pending[0].flush({ success: false, message: 'Refresh failed', data: null });
    for (const request of pending.slice(1)) request.flush(response([]));
    expect(component.ready()).toBe(false); expect(component.successMessage()).toContain('saved');
    component.generate(); http.expectNone(request => request.method === 'POST');
    component.refresh(); load({ MeetingRecurrence: [recurrence] }); expect(component.ready()).toBe(true);
  });

  it('clears a series selection that became inactive on refresh', () => {
    load(); component.selectSeries(5); component.refresh(); load({ MeetingSeries: [] });
    expect(component.seriesId()).toBeNull(); expect(component.actionError()).toContain('no longer active');
  });
});
