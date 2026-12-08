import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { environment } from '../../../environments/environment';
import { WorkCounts } from '../../core/services/my-work.service';
import { MyActionsPage } from './my-actions';

const base = environment.apiUrl;
const item = (id: number, statusName: string, extra: object = {}) => ({
  meetingActionItemId: id, meetingOccurrenceId: 42, meetingAgendaId: null, actionDescription: 'Replace guard ' + id, assignedToEmployeeId: 31,
  targetDate: '2026-11-20', priorityId: 1, createdBy: 30, createdOn: null, modifiedBy: null, modifiedOn: null, closedBy: null, closedOn: null,
  closedByName: null, isDeleted: 'N', actionItemStatusId: 1, statusName, statusActive: true, priorityName: 'High', assignedToName: 'Taylor',
  assignedToCode: 'E31', agendaTitle: null, version: 'v' + id, ...extra,
});
const entry = (id: number, statusName: string, view: object = {}, extra: object = {}) => ({
  view: { item: item(id, statusName, extra), canEdit: false, ownerEligible: true, isOverdue: false, allowedActions: [], ...view },
  meetingCode: 'SAFE-000042', meetingTitle: 'Line 4 toolbox talk', meetingStart: '2026-11-18T10:00:00', timeZone: 'Asia/Kolkata',
});
const notice = (id: number, kind: string, readOn: string | null = null) => ({
  id, kind, note: 'Replace guard 1', createdOn: '2026-12-01T04:30:00', readOn, meetingOccurrenceId: 42, meetingActionItemId: 1,
  meetingCode: 'SAFE-000042', meetingTitle: 'Line 4 toolbox talk', meetingStart: '2026-11-18T10:00:00', targetDate: '2026-11-20', fromName: 'Asha Rao',
});
const pageData = () => ({
  asOfDate: '2026-12-03', unreadNotices: 2, nextBeforeId: 9,
  actions: [entry(1, 'Open', { isOverdue: true, allowedActions: ['start', 'complete'] }), entry(2, 'In Progress'),
    entry(3, 'Completed', {}, { closedOn: '2026-11-30T05:00:00', closedByName: 'Taylor' })],
  notices: [notice(11, 'ActionAssigned'), notice(10, 'MinutesApproved'), notice(9, 'ActionOverdue', '2026-12-02T00:00:00')],
});

describe('MyActionsPage', () => {
  let fixture: ComponentFixture<MyActionsPage>;
  let page: MyActionsPage;
  let http: HttpTestingController;
  let refresh: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    refresh = vi.fn();
    await TestBed.configureTestingModule({
      declarations: [MyActionsPage], imports: [CommonModule, FormsModule, RouterModule.forRoot([])],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: WorkCounts, useValue: { refresh } }],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(MyActionsPage); page = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController); fixture.detectChanges();
    http.expectOne(base + '/my-work').flush({ success: true, message: '', data: pageData() }); fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });

  it('splits open work from finished work and counts overdue items', () => {
    expect(page.todo().map(a => a.view.item.meetingActionItemId)).toEqual([1, 2]);
    expect(page.done().map(a => a.view.item.meetingActionItemId)).toEqual([3]);
    expect(page.overdue()).toBe(1);
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Replace guard 1'); expect(text).toContain('overdue'); expect(text).not.toContain('Replace guard 3');
    expect(text).toContain('This action can be updated once its meeting has started.');
    page.tab.set('done'); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Replace guard 3');
  });

  it('starts an action and requires a note to complete it', () => {
    const [first] = page.todo();
    page.start(first);
    const start = http.expectOne(base + '/MeetingActionItem/1/transition');
    expect(start.request.body).toEqual({ version: 'v1', action: 'start', note: '' });
    start.flush({ success: true, message: '', data: {} });
    expect(page.success()).toBe('Marked as in progress.'); expect(refresh).toHaveBeenCalledWith(true);
    http.expectOne(base + '/my-work').flush({ success: true, message: '', data: pageData() });
    page.openComplete(page.todo()[0]); page.complete(page.todo()[0]);
    expect(page.error()).toBe('Describe what was done before marking the action complete.');
    page.note = '  Guard replaced  '; page.complete(page.todo()[0]);
    const done = http.expectOne(base + '/MeetingActionItem/1/transition');
    expect(done.request.body).toEqual({ version: 'v1', action: 'complete', note: 'Guard replaced' });
    done.flush({ errors: ['That transition is not available.'] }, { status: 409, statusText: 'Conflict' });
    expect(page.error()).toBe('That transition is not available.'); expect(page.completing()).toBe(1);
  });

  it('opens updates at the right page and marks them read', () => {
    const navigate = TestBed.inject(Router).navigate as unknown as ReturnType<typeof vi.fn>;
    expect(page.noticeTitle(page.notices()[0])).toBe('Asha Rao assigned you an action');
    page.openNotice(page.notices()[1]);
    http.expectOne(base + '/my-work/notices/10/read').flush({ success: true, message: '', data: 1 });
    expect(navigate).toHaveBeenCalledWith(['/meeting-minutes', 42]);
    page.openNotice(page.notices()[2]); http.expectNone(base + '/my-work/notices/9/read');
    expect(navigate).toHaveBeenCalledWith(['/meeting-actions', 42]);
    page.readAll();
    http.expectOne(base + '/my-work/notices/read-all').flush({ success: true, message: '2 notices marked as read.', data: 2 });
    expect(page.unread()).toBe(0); expect(page.notices().every(n => n.readOn)).toBe(true);
    page.moreNotices();
    const older = http.expectOne(r => r.url === base + '/my-work/notices' && r.params.get('beforeId') === '9');
    older.flush({ success: true, message: '', data: { items: [notice(8, 'ActionAssigned')], nextBeforeId: null } });
    expect(page.notices().length).toBe(4); expect(page.nextBeforeId()).toBeNull();
  });
});
