import { CommonModule } from '@angular/common';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { PeoplePicker } from './people-picker';
import { PlanMeetingPage } from './plan-meeting';

const base = environment.apiUrl;
const ok = <T>(data: T, message = '') => ({ success: true, message, data });
const pad = (n: number) => String(n).padStart(2, '0');
const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

describe('PlanMeetingPage', () => {
  let fixture: ComponentFixture<PlanMeetingPage>;
  let page: PlanMeetingPage;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [PlanMeetingPage], imports: [CommonModule, FormsModule, PeoplePicker, RouterModule.forRoot([])],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: AuthService, useValue: { user: signal({ employeeId: 31, employeeName: 'Taylor Smith' }) } }],
    }).compileComponents();
    fixture = TestBed.createComponent(PlanMeetingPage); page = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => http.verify());

  function choices(): void {
    http.expectOne(base + '/MeetingType').flush(ok([
      { meetingTypeId: 21, meetingTypeName: 'Safety committee', isRecurringAllowed: 'Y', isDeleted: 'N' },
      { meetingTypeId: 22, meetingTypeName: 'Incident review', isRecurringAllowed: 'N', isDeleted: 'N' },
      { meetingTypeId: 23, meetingTypeName: 'Retired', isRecurringAllowed: 'Y', isDeleted: 'Y' }]));
    http.expectOne(base + '/MeetingModeMaster').flush(ok([
      { meetingModeId: 12, meetingModeName: 'Physical', isDeleted: 'N' }, { meetingModeId: 11, meetingModeName: 'Online', isDeleted: 'N' },
      { meetingModeId: 13, meetingModeName: 'Hybrid', isDeleted: 'N' }]));
    http.expectOne(base + '/MeetingLookup/employees').flush(ok([
      { employeeId: 31, employeeName: 'Taylor Smith', employeeCode: 'E31' }, { employeeId: 33, employeeName: 'Alex Chen', employeeCode: 'E33' },
      { employeeId: 34, employeeName: 'Sam Roy', employeeCode: 'E34' }]));
    http.expectOne(base + '/MeetingLookup/recurrence-frequencies').flush(ok([
      { recurrenceFrequencyId: 71, frequencyName: 'Daily' }, { recurrenceFrequencyId: 72, frequencyName: 'Weekly' }]));
    http.expectOne(base + '/facility-integration/options').flush(ok({ structureVersion: 4, facilities: [{ id: 10, name: 'Plant', path: 'Plant', active: true, ancestorIds: [], typeName: 'Site' }] }));
    fixture.detectChanges();
  }

  it('starts with sensible defaults: online, hosted by the signed-in employee, tomorrow 10:00-11:00 in Asia/Kolkata', () => {
    choices();
    expect(page.ready()).toBe(true);
    expect(page.types().map(t => t.meetingTypeId)).toEqual([21, 22]);
    expect(page.form.meetingModeId).toBe(11); expect(page.form.hostEmployeeId).toBe(31);
    expect(page.form.date).toBe(day(1)); expect([page.form.startTime, page.form.endTime, page.form.timeZone]).toEqual(['10:00', '11:00', 'Asia/Kolkata']);
    expect(page.hostNote().get(31)).toBe('Host');
    expect(page.zones.some(z => z.zone === 'Asia/Kolkata')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('One meeting on');
  });

  it('checks the form before sending anything', () => {
    choices();
    page.submit(); expect(page.error()).toBe('Enter a meeting title.');
    page.form.title = 'Line 4 toolbox talk'; page.submit(); expect(page.error()).toBe('Choose a meeting type.');
    page.form.meetingTypeId = 21; page.form.endTime = '09:00'; page.submit(); expect(page.error()).toBe('The end time must be later than the start time.');
    page.form.endTime = '11:00'; page.form.meetingModeId = 12; page.submit(); expect(page.error()).toBe('Enter the location for an in-person or hybrid meeting.');
    page.form.meetingModeId = 11; page.form.date = day(-1); page.submit(); expect(page.error()).toBe('Choose a first meeting date from today onwards.');
    page.form.date = day(1); page.form.frequencyId = 72; page.form.days = []; page.submit(); expect(page.error()).toBe('Choose at least one weekday.');
    page.form.days = ['Monday']; page.form.endType = 'Date'; page.form.endDate = ''; page.submit(); expect(page.error()).toBe('Choose an end date on or after the first meeting.');
  });

  it('only offers repeating for meeting types that allow it', () => {
    choices();
    page.form.meetingTypeId = 21; page.form.frequencyId = 71; page.typeChanged(); expect(page.form.frequencyId).toBe(71);
    page.form.meetingTypeId = 22; page.typeChanged(); expect(page.form.frequencyId).toBeNull(); expect(page.repeatAllowed()).toBe(false);
  });

  it('sends a weekly plan in one request and shows the next steps', () => {
    choices();
    const monday = (() => { for (let i = 1; ; i++) { const d = day(i); if (new Date(d + 'T00:00:00').getDay() === 1) return d; } })();
    Object.assign(page.form, { title: '  Line 4 toolbox talk ', meetingTypeId: 21, meetingModeId: 12, physicalLocation: ' Canteen ', date: monday, facilityId: 10 });
    page.form.frequencyId = 72; page.frequencyChanged();
    expect(page.form.days).toEqual(['Monday']);
    page.toggleDay('Thursday', true); page.form.count = 6;
    expect(page.repeatSummary()).toMatch(/^Every week on Monday and Thursday, starting .+, 6 meetings in total\.$/);
    page.participants.set([33, 34]);
    page.form.hostEmployeeId = 33; page.hostChanged(); expect(page.participants()).toEqual([34]);
    page.submit(); page.submit();
    const request = http.expectOne(base + '/planner/meetings');
    expect(request.request.body).toEqual({
      title: 'Line 4 toolbox talk', meetingCodePrefix: null, meetingTypeId: 21, meetingModeId: 12, facilityId: 10, facilityVersion: 4,
      description: null, date: monday, startTime: '10:00:00', endTime: '11:00:00', timeZone: 'Asia/Kolkata', physicalLocation: 'Canteen',
      hostEmployeeId: 33, participantIds: [34],
      repeat: { recurrenceFrequencyId: 72, repeatInterval: 1, daysOfWeek: 'Monday,Thursday', dayOfMonth: null, monthOfYear: null,
        recurrenceEndType: 'Occurrences', endDate: null, totalOccurrences: 6 },
    });
    request.flush(ok({
      meetingSeriesId: 9, meetingCodePrefix: 'L4TT', timeZone: 'Asia/Kolkata', meetingCount: 6, participantCount: 2, rollingYear: false,
      first: { meetingOccurrenceId: 501, meetingCode: 'L4TT-000501', scheduledStartDateTime: `${monday}T10:00:00`, scheduledEndDateTime: `${monday}T11:00:00` },
      last: { meetingOccurrenceId: 506, meetingCode: 'L4TT-000506', scheduledStartDateTime: '2027-01-14T10:00:00', scheduledEndDateTime: '2027-01-14T11:00:00' },
    }, '6 meetings are scheduled with 2 participants. Invitations have not been sent yet.'));
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('6 meetings are scheduled'); expect(text).toContain('L4TT-000501 to L4TT-000506');
    expect(fixture.nativeElement.querySelector('a[href="/meeting-invitations/501"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/participants?occurrenceId=501"]')).not.toBeNull();
    page.planAnother();
    expect(page.result()).toBeNull(); expect(page.form.title).toBe(''); expect(page.participants()).toEqual([]); expect(page.form.meetingModeId).toBe(11);
  });

  it('sends an online one-off without a location and keeps the entries when the server refuses', () => {
    choices();
    Object.assign(page.form, { title: 'Fire drill review', meetingTypeId: 22, physicalLocation: 'ignored', meetingCodePrefix: ' FIRE ' });
    page.submit();
    const request = http.expectOne(base + '/planner/meetings');
    expect(request.request.body.repeat).toBeNull(); expect(request.request.body.physicalLocation).toBeNull();
    expect(request.request.body.meetingCodePrefix).toBe('FIRE'); expect(request.request.body.facilityVersion).toBeNull();
    request.flush({ success: false, message: 'Invalid', errors: { Title: ['Enter a meeting title.'] } }, { status: 400, statusText: 'Bad Request' });
    expect(page.error()).toBe('Enter a meeting title.'); expect(page.form.title).toBe('Fire drill review'); expect(page.result()).toBeNull();
  });

  it('explains a never-ending series in the summary', () => {
    choices();
    page.form.frequencyId = 71; page.form.interval = 2; page.form.endType = 'Never';
    expect(page.repeatSummary()).toContain('Every 2 days');
    expect(page.repeatSummary()).toContain('No end date: meetings are kept 12 months ahead');
  });
});
