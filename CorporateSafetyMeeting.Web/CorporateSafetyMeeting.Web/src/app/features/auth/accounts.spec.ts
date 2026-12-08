import { TestBed, ComponentFixture } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, RouterModule, convertToParamMap } from '@angular/router';
import { Accounts } from './accounts';

describe('Employee accounts', () => {
  let fixture: ComponentFixture<Accounts>; let http: HttpTestingController;
  const owner = { id: 1, employeeId: 31, employeeName: 'Owner', employeeCode: 'EMP31', username: 'owner', role: 'Administrator', enabled: true, employeeActive: true, mustChangePassword: false, createdAt: '' };
  beforeEach(() => {
    TestBed.configureTestingModule({ declarations: [Accounts], imports: [CommonModule, FormsModule, RouterModule.forRoot([])], providers: [provideHttpClient(), provideHttpClientTesting()] });
    fixture = TestBed.createComponent(Accounts); http = TestBed.inject(HttpTestingController); fixture.detectChanges();
    http.expectOne('/api/accounts').flush({ success: true, data: [owner] });
    http.expectOne('/api/MeetingLookup/employees').flush({ success: true, data: [{ employeeId: 31, employeeName: 'Owner' }, { employeeId: 33, employeeName: 'Employee' }] });
  });
  afterEach(() => http.verify());
  it('excludes existing accounts from provisioning and protects the owner', () => {
    const c = fixture.componentInstance;
    expect(c.availableEmployees().map(e => e.employeeId)).toEqual([33]);
    c.open('reset', owner); expect(c.mode()).toBeNull();
    fixture.detectChanges(); expect(fixture.nativeElement.textContent).not.toContain('Reset password');
  });
  it('validates matching passwords and suppresses duplicate provisioning', () => {
    const c = fixture.componentInstance; c.open('create'); c.employeeId = 33; c.username = 'employee'; c.password = 'Temporary-2026!'; c.confirmation = 'Mismatch-2026!';
    c.save(); http.expectNone('/api/accounts'); expect(c.error()).toContain('matching');
    c.confirmation = c.password; c.save(); c.save();
    const request = http.expectOne('/api/accounts'); expect(request.request.body.employeeId).toBe(33); expect(request.request.body.role).toBe('Employee');
    request.flush({ success: true, message: 'Created.' }); expect(c.password).toBe(''); expect(c.mode()).toBeNull();
    http.expectOne('/api/accounts').flush({ success: true, data: [owner] });
    http.expectOne('/api/MeetingLookup/employees').flush({ success: true, data: [] });
  });
  it('retains selections after a failure and clears sensitive inputs', () => {
    const c = fixture.componentInstance; c.open('create'); c.employeeId = 33; c.username = 'employee'; c.password = c.confirmation = 'Temporary-2026!'; c.save();
    http.expectOne('/api/accounts').flush({ message: 'Username already exists.' }, { status: 409, statusText: 'Conflict' });
    expect(c.username).toBe('employee'); expect(c.password).toBe(''); expect(c.confirmation).toBe(''); expect(c.busy()).toBe(false); expect(c.error()).toContain('already exists');
  });
  it('requires an explicit edit or reset before any account changes', () => {
    const c = fixture.componentInstance; const employee = { ...owner, id: 2, employeeId: 33, role: 'Employee' };
    c.open('edit', employee); c.enabled = false; http.expectNone('/api/accounts/2'); c.close(); http.expectNone('/api/accounts/2');
    c.open('reset', employee); c.password = 'Temporary-2026!'; c.close(); expect(c.password).toBe(''); http.expectNone('/api/accounts/2/reset-password');
  });
});

describe('Employee directory to account handoff', () => {
  let http: HttpTestingController;
  function open(id: number, accounts: object[] = [], employees: object[] = [{ employeeId: 33, employeeName: 'New employee' }]) {
    TestBed.configureTestingModule({ declarations: [Accounts], imports: [CommonModule, FormsModule, RouterModule.forRoot([])], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ employeeId: String(id) }) } } }] });
    const fixture = TestBed.createComponent(Accounts); http = TestBed.inject(HttpTestingController); fixture.detectChanges();
    http.expectOne('/api/accounts').flush({ success: true, data: accounts }); http.expectOne('/api/MeetingLookup/employees').flush({ success: true, data: employees }); return fixture;
  }
  afterEach(() => http.verify());
  it('preselects an active employee without a login', () => {
    const fixture = open(33); expect(fixture.componentInstance.mode()).toBe('create'); expect(fixture.componentInstance.employeeId).toBe(33); expect(fixture.componentInstance.role).toBe('Employee');
  });
  it('opens existing login access instead of provisioning a duplicate', () => {
    const fixture = open(33, [{ id: 2, employeeId: 33, role: 'Organizer', enabled: false }]);
    expect(fixture.componentInstance.mode()).toBe('edit'); expect(fixture.componentInstance.selected()?.id).toBe(2); expect(fixture.componentInstance.enabled).toBe(false);
  });
  it('refuses unavailable employees', () => {
    const fixture = open(999); expect(fixture.componentInstance.mode()).toBeNull(); expect(fixture.componentInstance.error()).toContain('Restore');
  });
  it('shows the protected owner without opening access controls', () => {
    const fixture = open(33, [{ id: 1, employeeId: 33, username: 'owner', role: 'Administrator', enabled: true }]);
    expect(fixture.componentInstance.mode()).toBeNull(); expect(fixture.componentInstance.search()).toBe('owner');
  });
});
