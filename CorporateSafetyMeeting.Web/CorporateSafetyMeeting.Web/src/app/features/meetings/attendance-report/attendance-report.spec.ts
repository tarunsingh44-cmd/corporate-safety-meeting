import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { AttendanceReport } from '../../../core/models/attendance-report.model';
import { ATTENDANCE_DOWNLOAD, AttendanceReportPage } from './attendance-report';

const endpoint = '/api/AttendanceReports/42';
const report: AttendanceReport = {
  meetingOccurrenceId: 42, meetingCode: 'SAFE-42', meetingTitle: 'Safety briefing', statusName: 'Completed', canReviewAll: true, asOf: '2026-11-24T09:00:00Z', provisional: false,
  totals: { people: 2, assigned: 2, recordedPeople: 1, notRecordedPeople: 1, originalRecords: 2, roomVisits: 2, openVisits: 0, duplicatePeople: 1, reviewedPeople: 1, unreviewedPeople: 0, withdrawnPeople: 0, changedEvidencePeople: 1 },
  originalStatuses: [{ statusName: 'Present', count: 2 }], reviewedStatuses: [{ statusName: 'Excused', count: 1 }],
  people: [
    { employeeId: 31, employeeName: 'Mira Patel', employeeCode: 'EMP31', employeeActive: true, roleName: 'Host', assignment: 'Assigned', isRequired: true,
      originalRecordCount: 2, originalStatuses: ['Present'], originalDurationMinutes: null, roomVisits: 2, openVisits: 0, duplicateRecords: true,
      reviewState: 'Evidence changed', reviewRevision: 1, lastReviewedStatus: 'Present', lastReviewedDurationMinutes: 4, reviewReason: 'Checked visits.', reviewedByName: 'Organizer', reviewedOn: '2026-11-24T08:00:00Z' },
    { employeeId: 33, employeeName: 'Noah Singh', employeeCode: 'EMP33', employeeActive: true, roleName: 'Participant', assignment: 'Assigned', isRequired: true,
      originalRecordCount: 0, originalStatuses: [], originalDurationMinutes: null, roomVisits: 0, openVisits: 0, duplicateRecords: false,
      reviewState: 'Reviewed', reviewRevision: 1, lastReviewedStatus: 'Excused', lastReviewedDurationMinutes: null, reviewReason: 'Confirmed absence.', reviewedByName: 'Organizer', reviewedOn: '2026-11-24T08:00:00Z' }
  ]
};
describe('Attendance report', () => {
  let fixture: ComponentFixture<AttendanceReportPage>, page: AttendanceReportPage, http: HttpTestingController;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const save = vi.fn();
  const load = (data = report, id = 42) => { http.expectOne('/api/AttendanceReports/' + id).flush({ success: true, data }); fixture.detectChanges(); };
  beforeEach(() => {
    save.mockReset(); params = new BehaviorSubject(convertToParamMap({ id: '42' }));
    TestBed.configureTestingModule({ declarations: [AttendanceReportPage], imports: [CommonModule, FormsModule, RouterModule.forRoot([])], providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { paramMap: params } }, { provide: ATTENDANCE_DOWNLOAD, useValue: save }] });
    fixture = TestBed.createComponent(AttendanceReportPage); page = fixture.componentInstance; http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); http.verify({ ignoreCancelled: true }); });
  it('distinguishes raw records, approved people, duplicates and changed evidence', () => {
    load(); const text = fixture.nativeElement.textContent;
    expect(text).toContain('Original statuses'); expect(text).toContain('Reviewed statuses'); expect(text).toContain('Multiple records');
    expect(text).toContain('Evidence changed'); expect(text).toContain('Previous: Present'); expect(text).toContain('Not recorded');
    expect(text).toContain('Excused'); expect(page.minutes(null)).toBe('Unknown'); expect(page.minutes(0)).toBe('Under 1 min');
  });
  it('shows personal/provisional scope without adding other people', () => {
    load({ ...report, canReviewAll: false, provisional: true, statusName: 'Active', people: [report.people[1]] });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Your attendance report'); expect(text).toContain('Personal scope'); expect(text).toContain('Provisional snapshot'); expect(text).not.toContain('Mira Patel');
  });
  it('filters only the preview and requests a fresh full-scope CSV', () => {
    load(); page.filter.set('reviewed'); expect(page.people().map(p => p.employeeId)).toEqual([33]);
    page.filter.set('attention'); expect(page.people().map(p => p.employeeId)).toEqual([31]);
    page.filter.set('all'); page.search.set('EMP33'); expect(page.people().length).toBe(1); page.download('people');
    const req = http.expectOne(endpoint + '/people.csv'); expect(req.request.params.keys()).toEqual([]); expect(req.request.responseType).toBe('blob');
    const blob = new Blob(['\uFEFF"Employee name"\r\n"Mira Patel"\r\n']);
    req.flush(blob, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename=attendance-42-meeting-people-20261124-090000.csv' } });
    expect(save).toHaveBeenCalledWith(blob, 'attendance-42-meeting-people-20261124-090000.csv'); expect(page.success()).toContain('fresh snapshot'); expect(page.exporting()).toBeNull();
  });
  it('prevents duplicate downloads and refreshes while exporting', () => {
    load(); page.download('records'); page.download('visits'); page.refresh();
    const req = http.expectOne(endpoint + '/records.csv'); http.expectNone(endpoint); http.expectNone(endpoint + '/visits.csv');
    req.flush(new Blob(['csv']), { headers: { 'Content-Type': 'text/csv' } }); expect(save.mock.calls[0][1]).toBe('attendance-42-records.csv');
  });
  it('never treats a JSON error envelope or empty response as a successful download', () => {
    load(); page.download('people'); http.expectOne(endpoint + '/people.csv').flush(new Blob(['{"success":false}']), { headers: { 'Content-Type': 'application/json' } });
    expect(save).not.toHaveBeenCalled(); expect(page.exportError()).toContain('did not return a CSV');
    page.download('visits'); http.expectOne(endpoint + '/visits.csv').flush(new Blob([]), { headers: { 'Content-Type': 'text/csv' } }); expect(save).not.toHaveBeenCalled();
  });
  it('does not use arbitrary server filenames and reports browser download failures', () => {
    load(); save.mockImplementationOnce(() => { throw new Error('Browser download failed'); }); page.download('people');
    http.expectOne(endpoint + '/people.csv').flush(new Blob(['csv']), { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="../../private.txt"' } });
    expect(save.mock.calls[0][1]).toBe('attendance-42-people.csv'); expect(page.success()).toBe(''); expect(page.exportError()).toContain('browser could not');
  });
  it('clears displayed attendance when a download loses access and allows refresh', () => {
    load(); page.download('people'); http.expectOne(endpoint + '/people.csv').flush(new Blob(['denied']), { status: 404, statusText: 'Not found' });
    expect(page.report()).toBeNull(); expect(page.error()).toContain('access changed'); expect(save).not.toHaveBeenCalled(); page.refresh(); load();
    expect(page.report()?.people.length).toBe(2);
  });
  it('cancels stale exports when navigating and never downloads the previous meeting afterward', () => {
    load(); page.download('people'); const stale = http.expectOne(endpoint + '/people.csv');
    params.next(convertToParamMap({ id: '43' })); expect(stale.cancelled).toBe(true); expect(page.exporting()).toBeNull(); expect(page.report()).toBeNull();
    load({ ...report, meetingOccurrenceId: 43 }, 43); expect(save).not.toHaveBeenCalled(); expect(page.search()).toBe('');
  });
  it('handles invalid routes, load failures and empty datasets without inventing attendance', () => {
    http.expectOne(endpoint).flush({ success: false, message: 'Unavailable.' }); expect(page.error()).toBe('Unavailable.');
    page.refresh(); load({ ...report, people: [], originalStatuses: [], reviewedStatuses: [] }); expect(fixture.nativeElement.textContent).toContain('No people or attendance records');
    params.next(convertToParamMap({ id: '0' })); expect(page.report()).toBeNull(); expect(page.error()).toContain('Invalid meeting'); http.expectNone('/api/AttendanceReports/0');
  });
  it('cancels in-flight reads and downloads on destruction', () => {
    load(); page.download('visits'); const pending = http.expectOne(endpoint + '/visits.csv'); fixture.destroy(); expect(pending.cancelled).toBe(true); expect(save).not.toHaveBeenCalled();
  });
});
