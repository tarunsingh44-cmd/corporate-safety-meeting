import { SetupTabs } from '../../meetings/setup-tabs';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../../core/services/auth.service';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { MeetingParticipants } from './meeting-participants';
import { PeoplePicker } from '../../planning/people-picker';
import { MeetingParticipant } from '../../../core/models/meeting-participant.model';

const base = environment.apiUrl;
const occurrence = { meetingOccurrenceId: 42, meetingSeriesId: 5, meetingCode: 'SAFETY-000042',
  occurrenceDate: '2026-11-02', scheduledStartDateTime: '2026-11-02T10:00:00', scheduledEndDateTime: '2026-11-02T11:00:00', statusName: 'Scheduled' };
const participant: MeetingParticipant = {
  meetingParticipantId: 7, meetingOccurrenceId: 42, meetingCode: 'SAFETY-000042', meetingTitle: 'Safety committee',
  employeeId: 31, employeeName: 'Taylor Smith', employeeCode: 'EMP31', participantRoleId: 92,
  participantRoleName: 'Participant', invitationStatusId: 101, invitationStatusName: 'Pending',
  attendanceStatusId: null, attendanceStatusName: null, isRequired: 'Y', remarks: 'Initial note',
  isDeleted: 'N', createdBy: 31, createdOn: '2026-10-31T10:00:00'
};
const response = <T>(data: T) => ({ success: true, message: '', data });
describe('MeetingParticipants', () => {
  let fixture: ComponentFixture<MeetingParticipants>;
  let component: MeetingParticipants;
  let http: HttpTestingController;
  let routeParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  beforeEach(async () => {
    routeParams = new BehaviorSubject(convertToParamMap({ occurrenceId: '42' }));
    await TestBed.configureTestingModule({
      declarations: [MeetingParticipants], imports: [SetupTabs, CommonModule, FormsModule, PeoplePicker, RouterModule.forRoot([])],
      providers: [{ provide: AuthService, useValue: { user: signal({ employeeId: 31, employeeName: 'Taylor Smith', employeeCode: 'EMP31' }) } }, provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { queryParamMap: routeParams.asObservable() } }]
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(MeetingParticipants); component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController); fixture.detectChanges(); http.expectOne(base + '/facility-integration/options').flush(response({structureVersion:1,facilities:[]}));
  });
  // The series default list loads alongside each meeting; tests that do not look at it answer it here.
  afterEach(() => { http.match(r => r.url.includes('/planner/series/') && r.method === 'GET').forEach(r => r.flush(response(null))); http.verify(); vi.restoreAllMocks(); });
  const seriesList = (people: object[] = []) => http.expectOne(base + '/planner/series/5/people')
    .flush(response({ meetingSeriesId: 5, title: 'Safety committee', upcomingMeetings: 3, people }));
  function choices(): void {
    http.match(base+'/facility-integration/options').forEach(r=>r.flush(response({structureVersion:1,facilities:[]})));
    http.expectOne(base + '/MeetingOccurrence').flush(response([occurrence, { ...occurrence, meetingOccurrenceId: 43, meetingCode: 'OTHER' }]));
    http.expectOne(base + '/MeetingLookup/employees').flush(response([
      { employeeId: 31, employeeName: 'Taylor Smith', employeeCode: 'EMP31' },
      { employeeId: 33, employeeName: 'Alex Chen', employeeCode: 'EMP33' }
    ]));
    http.expectOne(base + '/MeetingLookup/participant-roles').flush(response([{ id: 91, name: 'Host' }, { id: 92, name: 'Participant' }]));
    http.expectOne(base + '/MeetingLookup/invitation-statuses').flush(response([{ id: 101, name: 'Pending' }, { id: 102, name: 'Accepted' }]));
    http.expectOne(base + '/MeetingLookup/attendance-statuses').flush(response([{ id: 111, name: 'Present' }]));
  }
  function records(items: MeetingParticipant[] = [participant], id = 42): void {
    const request = http.expectOne(request => request.url === base + '/MeetingParticipant/occurrence/' + id);
    expect(request.request.params.get('includeRemoved')).toBe('true');
    request.flush(response(items)); fixture.detectChanges();
  }
  function editor(): void {
    component.actorId.set(33); component.openCreateForm();
    component.form = { employeeId: 31, participantRoleId: 92, invitationStatusId: 101,
      attendanceStatusId: null, isRequired: 'Y', remarks: '  Added  ' };
  }

  it('filters candidate employees without changing the existing roster and clears a hidden draft selection',()=>{
    choices();records();component.facilities.set([{id:10,name:'Team',path:'Team',active:true,ancestorIds:[10],typeName:'Team'}]);
    component.employees.set([{employeeId:31,employeeName:'Taylor',employeeCode:'EMP31',facilityIds:[]},{employeeId:33,employeeName:'Alex',employeeCode:'EMP33',facilityIds:[10]}]);
    component.openCreateForm();component.form.employeeId=31;component.filterFacility(10);
    expect(component.employeeChoices().map(e=>e.employeeId)).toEqual([33]);expect(component.form.employeeId).toBeNull();expect(component.participants()).toEqual([participant]);
  });
  it('adds several people to this meeting at once and reloads the list', () => {
    choices(); records(); seriesList();
    component.openBulk();
    expect(component.adding()).toBe(true); expect(component.bulk.roleId).toBe(92);
    expect(component.inMeeting().get(31)).toBe('Already in this meeting');
    component.addPeople(); expect(component.bulkError()).toBe('Tick at least one person.');
    component.picked.set([33]); component.bulk.isRequired = 'N'; component.addPeople(); component.addPeople();
    const request = http.expectOne(base + '/planner/meetings/42/people');
    expect(request.request.body).toEqual({ employeeIds: [33], participantRoleId: 92, isRequired: 'N' });
    request.flush({ success: true, message: '1 participant added. No invitation has been sent.', data: { added: 1, restored: 0, alreadyListed: 0, addedToList: 0, meetingsUpdated: 0 } });
    expect(component.adding()).toBe(false); expect(component.successMessage()).toBe('1 participant added. No invitation has been sent.');
    records(); seriesList();
  });
  it('adds people to every upcoming meeting through the series default list', () => {
    choices(); records(); seriesList();
    component.openBulk(); component.picked.set([33]); component.bulk.scope = 'series'; component.addPeople();
    const request = http.expectOne(base + '/planner/series/5/people');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ employeeIds: [33], participantRoleId: 92, isRequired: 'Y', applyToUpcoming: true });
    request.flush({ errors: ['This meeting series is inactive.'] }, { status: 400, statusText: 'Bad Request' });
    expect(component.adding()).toBe(true); expect(component.picked()).toEqual([33]); expect(component.bulkError()).toBe('This meeting series is inactive.');
  });
  it('copies people from another meeting, skipping anyone already on this one', () => {
    choices(); records(); seriesList();
    component.openBulk(); component.copyPeople(43);
    http.expectOne(r => r.url === base + '/MeetingParticipant/occurrence/43').flush(response([
      { ...participant, meetingOccurrenceId: 43 }, { ...participant, meetingParticipantId: 8, meetingOccurrenceId: 43, employeeId: 33 },
      { ...participant, meetingParticipantId: 9, meetingOccurrenceId: 43, employeeId: 99 }]));
    expect(component.picked()).toEqual([33]);
    expect(component.otherMeetings().map(o => o.meetingOccurrenceId)).toEqual([43]);
  });
  it('shows the series default list and takes someone off it after confirmation', () => {
    choices(); records();
    seriesList([{ employeeId: 33, employeeName: 'Alex Chen', employeeCode: 'EMP33', participantRoleId: 92, participantRoleName: 'Participant', isRequired: 'Y', archived: false }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.series-list').textContent).toContain('Alex Chen');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    component.removeDefault(component.seriesPeople()!.people[0]); http.expectNone(base + '/planner/series/5/people/33');
    component.removeDefault(component.seriesPeople()!.people[0]);
    expect(confirm).toHaveBeenCalledTimes(2);
    const request = http.expectOne(base + '/planner/series/5/people/33'); expect(request.request.method).toBe('DELETE');
    request.flush({ success: true, message: 'Removed from the default list.', data: true });
    expect(component.successMessage()).toBe('Removed from the default list.'); seriesList();
  });
  it('loads only the routed occurrence and renders names instead of raw IDs', async () => {
    choices(); records(); await fixture.whenStable();
    expect(component.occurrenceId()).toBe(42);
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('Taylor Smith');
    expect(fixture.nativeElement.querySelector('tbody').textContent).toContain('Participant');
    expect(component.actorId()).toBe(31); expect(component.canAct()).toBe(true);
    http.expectNone(base + '/MeetingParticipant');
  });
  it('blocks changes when the signed-in employee is unavailable', () => {
    choices(); records([]); component.actorId.set(null); component.openCreateForm(); expect(component.showForm()).toBe(false);
    component.actorId.set(999); component.openCreateForm(); expect(component.showForm()).toBe(false);
    component.actorId.set(33); component.openCreateForm(); expect(component.showForm()).toBe(true);
  });
  it('creates from named choices and reloads the scoped list without duplicate submissions', async () => {
    choices(); records([]); editor(); fixture.detectChanges(); await fixture.whenStable();
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    component.save();
    const request = http.expectOne(base + '/MeetingParticipant');
    expect(request.request.body).toEqual({ meetingOccurrenceId: 42, employeeId: 31, participantRoleId: 92,
      invitationStatusId: 101, attendanceStatusId: null, isRequired: 'Y', remarks: 'Added', createdBy: 33 });
    request.flush(response(participant)); records();
    expect(component.showForm()).toBe(false); expect(component.successMessage()).toContain('Participant added');
  });
  it('edits without moving employee/meeting or overwriting the original creator', () => {
    choices(); records(); component.actorId.set(33); component.openEditForm(participant);
    component.form.remarks = 'Updated'; component.save();
    const request = http.expectOne(base + '/MeetingParticipant/7');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toMatchObject({ meetingOccurrenceId: 42, employeeId: 31, createdBy: 31, modifiedBy: 33 });
    request.flush(response(null)); records([{ ...participant, remarks: 'Updated' }]);
    expect(component.participants()[0].remarks).toBe('Updated');
  });
  for (const [name, changes, expected] of [
    ['employee', { employeeId: null }, 'active employee'],
    ['role', { participantRoleId: null }, 'active participant role'],
    ['invitation', { invitationStatusId: 999 }, 'active invitation'],
    ['attendance', { attendanceStatusId: 999 }, 'active attendance'],
    ['required flag', { isRequired: 'X' }, 'attendance is required'],
    ['long remarks', { remarks: 'a'.repeat(501) }, '500']
  ]) it('validates ' + name + ' before sending a request', () => {
    choices(); records([]); editor(); Object.assign(component.form, changes); component.save();
    expect(component.formError()).toContain(expected); http.expectNone(base + '/MeetingParticipant');
  });
  it('directs removed duplicates to Restore instead of trying to reinsert them', () => {
    choices(); records([{ ...participant, isDeleted: 'Y' }]); editor(); component.save();
    expect(component.formError()).toContain('Restore'); http.expectNone(base + '/MeetingParticipant');
  });
  it('rejects an active duplicate', () => {
    choices(); records(); editor(); component.save();
    expect(component.formError()).toContain('already a participant'); http.expectNone(base + '/MeetingParticipant');
  });
  it('retains form input on API validation/conflict errors and allows retry', () => {
    choices(); records([]); editor(); component.save();
    http.expectOne(base + '/MeetingParticipant').flush({ errors: ['This employee was removed. Use Restore.'] }, { status: 409, statusText: 'Conflict' });
    expect(component.formError()).toContain('Use Restore'); expect(component.form.employeeId).toBe(31);
    expect(component.busy()).toBe(false); component.save();
    http.expectOne(base + '/MeetingParticipant').flush({ errors: { EmployeeId: ['Invalid employee.'] } }, { status: 400, statusText: 'Bad Request' });
    expect(component.formError()).toBe('Invalid employee.');
  });
  it('confirms removal, supplies the recording employee and reloads removed records', () => {
    choices(); records(); component.actorId.set(33);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    component.remove(participant); http.expectNone(request => request.method === 'DELETE');
    confirm.mockReturnValue(true); component.remove(participant); component.remove(participant);
    const request = http.expectOne(request => request.url === base + '/MeetingParticipant/7');
    expect(request.request.params.get('deletedBy')).toBe('33'); expect(request.request.method).toBe('DELETE');
    request.flush(response(null)); records([{ ...participant, isDeleted: 'Y' }]);
    component.view.set('removed'); expect(component.visibleParticipants()).toHaveLength(1);
    expect(component.activeParticipants()).toHaveLength(0);
  });
  it('restores the same record and displays the reloaded active participant', () => {
    const removed = { ...participant, isDeleted: 'Y' };
    choices(); records([removed]); component.actorId.set(33); component.restore(removed); component.restore(removed);
    const request = http.expectOne(base + '/MeetingParticipant/7/restore');
    expect(request.request.body).toEqual({ modifiedBy: 33 }); request.flush(response(participant)); records();
    expect(component.participants()[0].meetingParticipantId).toBe(7); expect(component.successMessage()).toContain('original record');
  });
  it('preserves unchanged retired selections during editing', () => {
    const retired = { ...participant, participantRoleId: 93, participantRoleName: 'Former role' };
    choices(); records([retired]); component.actorId.set(33); component.openEditForm(retired); component.save();
    const request = http.expectOne(base + '/MeetingParticipant/7'); expect(request.request.body.participantRoleId).toBe(93);
    request.flush(response(null)); records([retired]);
  });
  it('cancels stale reads when route context changes and never displays the previous meeting list', () => {
    choices();
    const previous = http.expectOne(request => request.url.endsWith('/occurrence/42'));
    routeParams.next(convertToParamMap({ occurrenceId: '43' }));
    expect(previous.cancelled).toBe(true); records([], 43); expect(component.occurrenceId()).toBe(43);
    expect(component.participants()).toEqual([]);
  });
  it('blocks edits after a failed participant load and supports refresh retry', () => {
    choices(); http.expectOne(request => request.url.endsWith('/occurrence/42')).flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    component.actorId.set(33); component.openCreateForm(); expect(component.showForm()).toBe(false);
    expect(component.listError()).toContain('Unable to load');
    component.refresh(); choices(); records(); expect(component.canAct()).toBe(true);
  });
  it('blocks mutations when a successful write cannot be reloaded', () => {
    choices(); records([]); editor(); component.save(); http.expectOne(base + '/MeetingParticipant').flush(response(participant));
    http.expectOne(request => request.url.endsWith('/occurrence/42')).flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    expect(component.successMessage()).toContain('added'); expect(component.listReady()).toBe(false);
    component.openCreateForm(); expect(component.showForm()).toBe(false);
  });
  it('filters by name/code/role within the active or removed list', () => {
    choices(); records([participant, { ...participant, meetingParticipantId: 8, employeeId: 33, employeeName: 'Alex Chen', employeeCode: 'EMP33', isDeleted: 'Y' }]);
    component.search.set('emp31'); expect(component.visibleParticipants()).toHaveLength(1);
    component.view.set('removed'); expect(component.visibleParticipants()).toHaveLength(0);
    component.search.set('alex'); expect(component.visibleParticipants()[0].employeeId).toBe(33);
  });
  it('does not let a form silently switch its occurrence', () => {
    choices(); records([]); editor(); component.selectOccurrence(43); component.refresh();
    expect(component.occurrenceId()).toBe(42); expect(component.showForm()).toBe(true);
  });
});
