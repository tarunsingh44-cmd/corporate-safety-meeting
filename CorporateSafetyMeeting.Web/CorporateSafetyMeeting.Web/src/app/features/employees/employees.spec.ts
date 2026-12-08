import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { EmployeeRecord } from '../../core/services/employees.service';
import { EmployeesPage } from './employees';

describe('Employee directory workflow', () => {
  let fixture: ComponentFixture<EmployeesPage>, page: EmployeesPage, http: HttpTestingController;
  const person: EmployeeRecord = { employeeId: 13, employeeName: 'Mira Rao', employeeCode: 'EMP013', email: 'mira@example.invalid', phoneNumber: null, department: 'Safety', designation: null, plant: null, reportingManager: null, isActive: true, version: '100', accountId: null, username: null, accountRole: null, accountEnabled: null, mustChangePassword: null, isOwner: false };
  const owner = { ...person, employeeId: 12, employeeName: 'Owner', employeeCode: 'EMP012', accountId: 1, isOwner: true };
  const archived = { ...person, employeeId: 14, employeeName: 'Archived person', employeeCode: 'EMP014', isActive: false, accountId: 3, accountEnabled: false };
  function facilityChoices(){http.match('/api/facility-integration/options').filter(r=>!r.cancelled).forEach(r=>r.flush({success:true,data:{structureVersion:1,facilities:[{id:10,name:'Safety',path:'Company / Safety',active:true,ancestorIds:[1,10],typeName:'Team'},{id:11,name:'Operations',path:'Company / Operations',active:true,ancestorIds:[1,11],typeName:'Team'}]}}));}
  beforeEach(() => {
    TestBed.configureTestingModule({ declarations: [EmployeesPage], imports: [CommonModule, FormsModule, RouterModule.forRoot([])], providers: [provideHttpClient(), provideHttpClientTesting()] });
    fixture = TestBed.createComponent(EmployeesPage); page = fixture.componentInstance; http = TestBed.inject(HttpTestingController);
    fixture.detectChanges(); http.expectOne('/api/employees').flush({ success: true, data: [owner, person, archived] }); facilityChoices(); fixture.detectChanges();
  });
  afterEach(() => { fixture.destroy(); http.verify({ ignoreCancelled: true }); });
  it('shows active people by default and searches archived profiles without losing their identity', () => {
    expect(page.visible().map(p => p.employeeId)).toEqual([12,13]); expect(page.needsLogin()).toBe(1);
    page.filter.set('archived'); page.search.set(' emp014 '); fixture.detectChanges();
    expect(page.visible().map(p => p.employeeId)).toEqual([14]); expect(fixture.nativeElement.textContent).toContain('Sign-in disabled');
    page.filter.set('all'); page.search.set('mira'); expect(page.visible().length).toBe(3);
  });
  it('filters additional facility assignments and submits an explicit primary transfer without silently retaining the old facility',()=>{
    const assigned={...person,primaryFacilityId:10,facilityVersion:7,facilityIds:[10,11]};
    page.employees.set([assigned,owner]);page.facilityFilter.set(11);expect(page.visible()).toEqual([assigned]);
    page.open(assigned);expect(page.form.keepPreviousFacility).toBe(false);page.form.primaryFacilityId=11;page.save();
    const r=http.expectOne('/api/employees/13');expect(r.request.body.primaryFacilityId).toBe(11);expect(r.request.body.facilityVersion).toBe(7);expect(r.request.body.keepPreviousFacility).toBe(false);
    r.flush({success:true,data:{...assigned,primaryFacilityId:11,facilityIds:[11],facilityVersion:8}});
  });
  it('saves once then navigates to account creation with the new employee selected', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page.open(); page.form = { ...person, employeeName: ' New person ', employeeCode: 'NEW001', email: 'new@example.invalid' };
    page.save(true); page.save(true);
    const write = http.expectOne('/api/employees'); expect(write.request.method).toBe('POST'); expect(write.request.body.employeeName).toBe('New person'); expect(write.request.body.employeeId).toBeUndefined();
    write.flush({ success: true, data: { ...person, employeeId: 15, employeeName: 'New person', employeeCode: 'NEW001' } });
    expect(navigate).toHaveBeenCalledWith(['/accounts'], { queryParams: { employeeId: 15 } }); expect(page.editing()).toBe(false); expect(page.busy()).toBe(false);
  });
  it('preserves the draft and selected employee after a conflicting edit', () => {
    page.open(person); page.form.employeeName = 'Changed name'; page.save();
    const write = http.expectOne('/api/employees/13'); expect(write.request.body.version).toBe('100');
    write.flush({ message: 'This employee changed. Refresh employees and try again.' }, { status: 409, statusText: 'Conflict' });
    expect(page.editing()).toBe(true); expect(page.form.employeeName).toBe('Changed name'); expect(page.employees().find(e => e.employeeId === 13)?.employeeName).toBe('Mira Rao'); expect(page.error()).toContain('Refresh');
    page.load(); http.expectNone('/api/employees'); page.cancel(); page.load(); http.expectOne('/api/employees').flush({ success: true, data: [owner, person, archived] }); facilityChoices();
  });
  it('requires confirmation before archiving and keeps the directory intact on failure', () => {
    page.ask(person, false); http.expectNone('/api/employees/13/archive'); page.cancel(); expect(page.confirmation()).toBeNull();
    page.ask(person, false); page.confirm(); page.confirm();
    const request = http.expectOne('/api/employees/13/archive'); expect(request.request.body).toEqual({ version: '100' });
    request.flush({ message: 'Refresh employees.' }, { status: 409, statusText: 'Conflict' });
    expect(page.confirmation()).not.toBeNull(); expect(page.visible().some(e => e.employeeId === 13)).toBe(true); expect(page.busy()).toBe(false);
  });
  it('protects the owner and restores the existing employee with disabled login', () => {
    page.ask(owner, false); expect(page.confirmation()).toBeNull();
    const row = Array.from(fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLElement>).find(e => e.textContent?.includes('Workspace owner'));
    expect(row?.textContent).not.toContain('Archive');
    page.open(archived); expect(page.editing()).toBe(false);
    page.filter.set('archived'); page.ask(archived, true); page.confirm();
    http.expectOne('/api/employees/14/restore').flush({ success: true, data: { ...archived, isActive: true, version: '101' } }); fixture.detectChanges();
    expect(page.filter()).toBe('active'); expect(page.saved()?.employeeId).toBe(14); expect(page.loginStatus(page.saved()!)).toBe('Sign-in disabled');
    expect(fixture.nativeElement.querySelector('.next-step a').textContent).toContain('Manage login');
  });
  it('cannot add people when loading failed and offers a usable retry', () => {
    page.load(); http.expectOne('/api/employees').flush({ message: 'API unavailable.' }, { status: 503, statusText: 'Unavailable' }); facilityChoices();
    page.open(); expect(page.editing()).toBe(false); expect(page.ready()).toBe(false);
    page.load(); http.expectOne('/api/employees').flush({ success: true, data: [person] }); facilityChoices(); page.open(); expect(page.editing()).toBe(true);
  });
});
