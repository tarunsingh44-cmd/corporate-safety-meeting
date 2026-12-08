import { SetupTabs } from '../setup-tabs';
import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { MeetingSchedule } from '../../../core/models/meeting-schedule.model';
import { MeetingSchedules } from './meeting-schedules';

const schedulesUrl = `${environment.apiUrl}/MeetingSchedule`;
const seriesUrl = `${environment.apiUrl}/MeetingSeries`;
const series = { meetingSeriesId: 5, meetingCodePrefix: 'CSM', title: 'Safety committee', meetingTypeId: 1,
  meetingModeId: 1, isRecurring: 'N', isActive: 'Y' };
const schedule: MeetingSchedule = {
  meetingScheduleId: 4, meetingSeriesId: 5, meetingTitle: 'Safety committee', startDate: '2026-10-23',
  startTime: '10:00:00', endTime: '11:00:00', timeZone: 'Asia/Kolkata', physicalLocation: 'Room A',
  onlineMeetingEnabled: 'N', isActive: 'Y', createdOn: '2026-10-23T09:00:00'
};
const response = <T>(data: T) => ({ success: true, message: '', data, errors: null, timestamp: '2026-10-23T09:00:00Z' });

describe('MeetingSchedules', () => {
  let fixture: ComponentFixture<MeetingSchedules>;
  let component: MeetingSchedules;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [MeetingSchedules],
      imports: [SetupTabs, CommonModule, FormsModule, RouterModule.forRoot([])],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();
    fixture = TestBed.createComponent(MeetingSchedules);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  function load(items: MeetingSchedule[] = [schedule]): void {
    http.expectOne(schedulesUrl).flush(response(items));
    http.expectOne(seriesUrl).flush(response([series]));
    http.match(`${environment.apiUrl}/MeetingModeMaster`).forEach(r => r.flush(response([{ meetingModeId: 1, meetingModeName: 'Hybrid', isDeleted: 'N' }, { meetingModeId: 2, meetingModeName: 'Physical', isDeleted: 'N' }])));
    fixture.detectChanges();
  }

  function openValidForm(): void {
    component.openCreateForm();
    component.form = {
      meetingSeriesId: 5, startDate: '2026-10-23', startTime: '10:00', endTime: '11:00',
      timeZone: 'Asia/Kolkata', physicalLocation: ' Room B ', onlineMeetingEnabled: 'Y'
    };
  }

  it('follows the series meeting mode and offers a time-zone picker', () => {
    load(); component.openCreateForm(); component.form.meetingSeriesId = 5; component.seriesChanged(); fixture.detectChanges();
    expect(component.mode()).toBe('hybrid'); expect(component.form.onlineMeetingEnabled).toBe('Y');
    expect(fixture.nativeElement.textContent).toContain('in person and online (Hybrid)');
    expect(Array.from(fixture.nativeElement.querySelectorAll('#schedule-zone option'), (o: any) => o.value)).toContain('Asia/Kolkata');
    component.form = { ...component.form, startDate: '2026-10-23', startTime: '10:00', endTime: '11:00', physicalLocation: ' ' };
    component.saveSchedule(); expect(component.formError()).toBe('Enter a physical location for this hybrid meeting.');
    http.expectNone(schedulesUrl);
  });
  it('shows deactivated schedules on request and restores them', () => {
    load();
    component.toggleInactive(true);
    http.expectOne(r => r.url === schedulesUrl && r.params.get('includeInactive') === 'true').flush(response([schedule, { ...schedule, meetingScheduleId: 9, isActive: 'N' }]));
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows[1].textContent).toContain('Deactivated'); expect(rows[1].textContent).toContain('Restore'); expect(rows[1].textContent).not.toContain('Edit');
    component.restoreSchedule({ ...schedule, meetingScheduleId: 9, isActive: 'N' });
    const restore = http.expectOne(schedulesUrl + '/9/restore'); expect(restore.request.method).toBe('POST');
    restore.flush({ success: true, message: 'Schedule restored.', data: null });
    expect(component.successMessage()).toBe('Schedule restored.');
    http.expectOne(r => r.url === schedulesUrl && r.params.get('includeInactive') === 'true').flush(response([schedule]));
  });
  it('explains when a schedule cannot be restored before its series', () => {
    load(); component.restoreSchedule({ ...schedule, isActive: 'N' });
    http.expectOne(schedulesUrl + '/4/restore').flush({ success: false, message: 'Restore its meeting series first, then restore this schedule.' }, { status: 409, statusText: 'Conflict' });
    expect(component.errorMessage()).toContain('Restore its meeting series first');
  });
  it('renders returned schedules and a named series dropdown', async () => {
    load();
    openValidForm();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('Safety committee');
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('2026-10-23');
    expect(fixture.nativeElement.querySelector('#schedule-series').textContent).toContain('Safety committee (CSM)');
    expect(component.loading()).toBe(false);
    expect(component.loadingSeries()).toBe(false);
  });

  it('submits the form using the API date, time and flag contract, then reloads saved data', async () => {
    load([]);
    openValidForm();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const request = http.expectOne(schedulesUrl);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      meetingSeriesId: 5, startDate: '2026-10-23', startTime: '10:00:00', endTime: '11:00:00',
      timeZone: 'Asia/Kolkata', physicalLocation: 'Room B', onlineMeetingEnabled: 'Y'
    });
    request.flush(response({ ...schedule, ...request.request.body }));
    expect(component.saving()).toBe(false);
    expect(component.showForm()).toBe(false);
    http.expectOne(schedulesUrl).flush(response([{ ...schedule, physicalLocation: 'Room B' }]));
    expect(component.schedules()[0].physicalLocation).toBe('Room B');
    expect(component.successMessage()).toContain('created');
  });

  it('reloads after a successful update with null response data', () => {
    load();
    component.openEditForm(schedule);
    component.form.startTime = '10:30:00';
    component.saveSchedule();
    const request = http.expectOne(`${schedulesUrl}/4`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body.startTime).toBe('10:30:00');
    request.flush(response(null));
    http.expectOne(schedulesUrl).flush(response([{ ...schedule, startTime: '10:30:00' }]));
    expect(component.schedules()[0].startTime).toBe('10:30:00');
    expect(component.successMessage()).toContain('updated');
  });

  it.each([
    { field: 'meetingSeriesId', value: 999, message: 'active meeting series' },
    { field: 'startDate', value: '2026-02-30', message: 'valid meeting date' },
    { field: 'startTime', value: '', message: 'valid start and end times' },
    { field: 'endTime', value: '10:00', message: 'later than start time' },
    { field: 'endTime', value: '09:00', message: 'later than start time' },
    { field: 'timeZone', value: 'Invalid/Zone', message: 'valid time zone' },
    { field: 'physicalLocation', value: 'x'.repeat(251), message: '250 characters' }
  ])('rejects invalid $field before sending a request', ({ field, value, message }) => {
    load();
    openValidForm();
    component.form = { ...component.form, [field]: value };
    component.saveSchedule();
    http.expectNone(schedulesUrl);
    expect(component.formError()).toContain(message);
    expect(component.saving()).toBe(false);
  });

  it('preserves fractional seconds and compares equivalent clock formats correctly', () => {
    load();
    openValidForm();
    component.form.startTime = '10:00:00';
    component.form.endTime = '10:00:00.1';
    component.saveSchedule();
    const request = http.expectOne(schedulesUrl);
    expect(request.request.body.endTime).toBe('10:00:00.1');
    request.flush(response(schedule));
    http.expectOne(schedulesUrl).flush(response([schedule]));
  });

  it('blocks duplicate saves and form replacement while a save is in flight', () => {
    load();
    openValidForm();
    component.saveSchedule();
    component.saveSchedule();
    component.cancelForm();
    component.openEditForm(schedule);
    fixture.detectChanges();
    expect(component.showForm()).toBe(true);
    expect(component.editingSchedule()).toBeNull();
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(true);
    http.expectOne(schedulesUrl).flush(response(schedule));
    http.expectOne(schedulesUrl).flush(response([schedule]));
  });

  it('keeps entered values and permits retry after an ASP.NET validation response', () => {
    load();
    openValidForm();
    component.saveSchedule();
    http.expectOne(schedulesUrl).flush({
      title: 'Validation failed.', errors: { StartDate: ['Please select a permitted date.'] }
    }, { status: 400, statusText: 'Bad Request' });
    expect(component.formError()).toBe('Please select a permitted date.');
    expect(component.saving()).toBe(false);
    expect(component.showForm()).toBe(true);
    expect(component.form.startDate).toBe('2026-10-23');
    component.saveSchedule();
    http.expectOne(schedulesUrl).flush(response(schedule));
    http.expectOne(schedulesUrl).flush(response([schedule]));
  });

  it('does not close the form when the response envelope reports failure', () => {
    load();
    openValidForm();
    component.saveSchedule();
    http.expectOne(schedulesUrl).flush({ ...response(null), success: false, message: 'Schedule rejected.' });
    expect(component.formError()).toBe('Schedule rejected.');
    expect(component.showForm()).toBe(true);
    expect(component.saving()).toBe(false);
  });

  it('keeps an unavailable series visible while requiring an active selection', () => {
    load();
    component.openEditForm({ ...schedule, meetingSeriesId: 99, meetingTitle: 'Retired series' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#schedule-series').textContent).toContain('Retired series (inactive or unavailable)');
    component.saveSchedule();
    http.expectNone(`${schedulesUrl}/4`);
    expect(component.formError()).toContain('active meeting series');
  });

  it('does not deactivate unless confirmed, then removes only the affected schedule', () => {
    load([schedule, { ...schedule, meetingScheduleId: 8 }]);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    component.deactivateSchedule(schedule);
    http.expectNone(`${schedulesUrl}/4`);
    confirm.mockReturnValue(true);
    component.deactivateSchedule(schedule);
    component.deactivateSchedule(schedule);
    const request = http.expectOne(`${schedulesUrl}/4`);
    expect(request.request.method).toBe('DELETE');
    request.flush(response(null));
    expect(component.schedules().map(item => item.meetingScheduleId)).toEqual([8]);
    expect(component.deactivatingId()).toBeNull();
  });

  it('retains a schedule when deactivation fails and resets the pending state', () => {
    load();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    component.deactivateSchedule(schedule);
    http.expectOne(`${schedulesUrl}/4`).flush('Server error', { status: 500, statusText: 'Server Error' });
    expect(component.schedules()).toEqual([schedule]);
    expect(component.deactivatingId()).toBeNull();
    expect(component.errorMessage()).toBe('Unable to deactivate the schedule.');
  });

  it('shows a series lookup failure without hiding the schedule list, and retries on refresh', () => {
    http.expectOne(schedulesUrl).flush(response([schedule]));
    http.expectOne(seriesUrl).flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(component.loadingSeries()).toBe(false);
    expect(component.seriesError()).toContain('Unable to load meeting series');
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('Safety committee');
    component.refresh();
    load();
    expect(component.seriesError()).toBe('');
  });

  it('distinguishes an empty result from a failed schedule request', () => {
    http.expectOne(schedulesUrl).flush({ ...response(null), success: false, message: 'Cannot load schedules.' });
    http.expectOne(seriesUrl).flush(response([series]));
    fixture.detectChanges();
    expect(component.loading()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Cannot load schedules.');
    expect(fixture.nativeElement.textContent).not.toContain('No active schedules yet.');
    component.refresh();
    load([]);
    expect(fixture.nativeElement.textContent).toContain('No active schedules yet.');
  });
});
