import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IncidentsPage } from './incidents';
import { environment } from '../../../environments/environment';
import { IncidentRecord } from '../../core/services/incidents.service';

const url = environment.apiUrl + '/incidents';
const options = (overrides = {}) => ({ incidentTypes: ['Injury', 'Near miss'], severities: ['Low', 'High'], statuses: ['Open', 'Under review', 'Closed'],
  people: [{ employeeId: 5, employeeName: 'Rae Reporter', employeeCode: 'E5', department: null }, { employeeId: 6, employeeName: 'Wes Witness', employeeCode: 'E6', department: null }],
  meetingModes: [{ id: 1, name: 'Online' }], currentEmployeeId: 9, canChooseReporter: true, canCreateMeeting: true, reviewMeetingTypeAvailable: true,
  facilities: [{ id: 10, path: 'Company / Site A' }, { id: 11, path: 'Company / Site A / Team 1' }, { id: 20, path: 'Company / Site B' }],
  defaultFacilityId: 10, managedFacilityIds: [10, 11], ...overrides });
const incident = (overrides: Partial<IncidentRecord> = {}): IncidentRecord => ({ incidentId: 1, incidentNumber: 'INC-000001', title: 'Cut on blade', incidentType: 'Injury',
  severity: 'High', occurredOn: '2026-11-28T09:30:00', location: 'Line 4', description: 'Finger cut.', immediateAction: null, reportedBy: 5, reportedByName: 'Rae Reporter',
  reportedByCode: 'E5', createdOn: '2026-11-28T10:00:00', meetingOccurrenceId: null, meetingCode: null, meetingStatus: null, meetingStart: null,
  people: [{ employeeId: 6, employeeName: 'Wes Witness', employeeCode: 'E6', involvement: 'Witness' }], facilityId: 11, facilityPath: 'Company / Site A / Team 1',
  status: 'Open', outcome: null, closedOn: null, closedByName: null, modifiedOn: null, version: 3, canEdit: true, canManage: true, ...overrides });

describe('IncidentsPage', () => {
  let fixture: ComponentFixture<IncidentsPage>;
  let http: HttpTestingController;
  const page = () => fixture.componentInstance;
  const buttons = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')) as HTMLButtonElement[];
  const click = (label: string) => { buttons().find(b => b.textContent?.trim() === label)!.click(); fixture.detectChanges(); };
  function load(rows: IncidentRecord[], opts = options()) {
    http.expectOne(url + '/options').flush({ success: true, message: '', data: opts });
    http.expectOne(url).flush({ success: true, message: '', data: rows });
    fixture.detectChanges();
  }
  beforeEach(async () => {
    await TestBed.configureTestingModule({ declarations: [IncidentsPage], imports: [CommonModule, FormsModule, RouterModule.forRoot([])],
      providers: [provideHttpClient(), provideHttpClientTesting()] }).compileComponents();
    fixture = TestBed.createComponent(IncidentsPage); http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it('counts reports by status and offers only the actions each report allows', () => {
    load([incident(), incident({ incidentId: 2, incidentNumber: 'INC-000002', status: 'Closed', outcome: 'Guard fitted.', closedByName: 'Ola Organizer', canEdit: false }),
      incident({ incidentId: 3, incidentNumber: 'INC-000003', canEdit: false, canManage: false })]);
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Open2'); expect(text).toContain('Closed1');
    const labels = buttons().map(b => b.textContent?.trim());
    expect(labels.filter(l => l === 'Correct report')).toHaveLength(1);
    expect(labels.filter(l => l === 'Close…')).toHaveLength(1);
    expect(labels.filter(l => l === 'Reopen…')).toHaveLength(1);
    expect(labels.filter(l => l === 'Create meeting')).toHaveLength(1);
    click('Closed1'); expect(page().visible().map(i => i.incidentId)).toEqual([2]);
  });

  it('corrects a report with its version, without changing the reporter', () => {
    load([incident()]);
    click('Correct report');
    expect(page().report.title).toBe('Cut on blade'); expect(page().report.witnessIds).toEqual([6]); expect(page().report.facilityId).toBe(11);
    expect(page().facilityChoices().map(f => f.id)).toEqual([10, 11]); // An organizer keeps the report within their sites.
    page().report.severity = 'Low'; page().submitReport();
    const request = http.expectOne(url + '/1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(expect.objectContaining({ severity: 'Low', version: 3, facilityId: 11, occurredOn: '2026-11-28T09:30:00' }));
    expect('reportedBy' in request.request.body).toBe(false);
    request.flush({ success: true, message: 'INC-000001 updated.', data: incident({ severity: 'Low', version: 4 }) });
    expect(page().incidents()[0].version).toBe(4); expect(page().success()).toBe('INC-000001 updated.'); expect(page().reporting()).toBe(false);
  });

  it('requires the outcome before closing, then records it', () => {
    load([incident()]);
    click('Close…');
    expect(fixture.nativeElement.textContent).toContain('Outcome: what was found and what was done');
    page().submitStatus(); http.expectNone(url + '/1/status');
    expect(page().statusError()).toContain('Describe the outcome');
    page().statusNote = '  Guard fitted and team retrained.  '; page().submitStatus();
    const request = http.expectOne(url + '/1/status');
    expect(request.request.body).toEqual({ status: 'Closed', note: 'Guard fitted and team retrained.', version: 3 });
    request.flush({ success: true, message: 'INC-000001 closed.', data: incident({ status: 'Closed', outcome: 'Guard fitted and team retrained.', canEdit: false, version: 4 }) });
    fixture.detectChanges();
    expect(page().statusDraft()).toBeNull(); expect(fixture.nativeElement.textContent).toContain('Reopen…');
  });

  it('loads the history once, when the details are opened', () => {
    load([incident()]);
    page().loadHistory(page().incidents()[0]);
    http.expectOne(url + '/1').flush({ success: true, message: '', data: incident({ history: [
      { id: 2, action: 'Edited', note: null, changes: ['Severity'], changedByName: 'Rae Reporter', changedOn: '2026-11-28T11:00:00' },
      { id: 1, action: 'Reported', note: null, changes: [], changedByName: 'Rae Reporter', changedOn: '2026-11-28T10:00:00' }] }) });
    page().loadHistory(page().incidents()[0]); http.expectNone(url + '/1');
    fixture.detectChanges();
    const history = (fixture.nativeElement as HTMLElement).querySelector('.incident-history')!.textContent!;
    expect(history).toContain('Edited'); expect(history).toContain('Severity');
  });

  it('starts a new report at the person\'s own facility and lets employees choose any site', () => {
    load([], options({ canChooseReporter: false, canCreateMeeting: false, managedFacilityIds: [], defaultFacilityId: 11 }));
    click('Report an incident');
    expect(page().report.facilityId).toBe(11); expect(page().facilityChoices().map(f => f.id)).toEqual([10, 11, 20]);
  });
});
