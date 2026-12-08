import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Dashboard, localDate } from './dashboard';
import { environment } from '../../../environments/environment';

const url = environment.apiUrl + '/MeetingOccurrence/overview';
const counts = (overrides = {}) => ({ today: 1, week: 2, upcoming: 3, active: 1, overdue: 0, past: 4, all: 7, ...overrides });
const meeting = (id: number, statusName: string, day: string, extra = {}) => ({ meetingOccurrenceId: id, meetingCode: 'SAFE-' + id,
  meetingTitle: 'Meeting ' + id, statusName, occurrenceDate: day, scheduledStartDateTime: day + 'T10:00:00', scheduledEndDateTime: day + 'T11:00:00', ...extra });
const page = (items: object[], extra = {}) => ({ success: true, message: '', data: { today: '2026-12-03', view: 'upcoming', counts: counts(),
  featured: null, items, total: items.length, page: 1, pageSize: 20, ...extra } });

describe('Dashboard (Overview)', () => {
  let fixture: ComponentFixture<Dashboard>;
  let http: HttpTestingController;
  const next = (): TestRequest => http.expectOne(r => r.url === url);
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  beforeEach(async () => {
    await TestBed.configureTestingModule({ declarations: [Dashboard],
      imports: [CommonModule, FormsModule, RouterModule.forRoot([])], providers: [provideHttpClient(), provideHttpClientTesting()] }).compileComponents();
    fixture = TestBed.createComponent(Dashboard); http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.useRealTimers(); });

  it('asks the server for one page of upcoming meetings and shows counts, the featured meeting and date headings', () => {
    const request = next();
    expect(request.request.params.get('view')).toBe('upcoming'); expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('pageSize')).toBe('20'); expect(request.request.params.get('today')).toBe(localDate());
    expect(request.request.params.has('status')).toBe(false); expect(request.request.params.has('search')).toBe(false);
    const live = meeting(1, 'Active', '2026-12-02', { canManageParticipants: true });
    request.flush(page([live, meeting(2, 'Scheduled', '2026-12-03'), meeting(3, 'Scheduled', '2026-12-04'), meeting(4, 'Scheduled', '2026-12-20')], { featured: live }));
    fixture.detectChanges();
    expect(text()).toContain('Happening now'); expect(text()).toContain('Meeting 1');
    expect(Array.from(fixture.nativeElement.querySelectorAll('.list-group-heading')).map((h: any) => h.textContent)).toEqual(['In progress', 'Today', 'Tomorrow', 'Later']);
    const cards = Array.from(fixture.nativeElement.querySelectorAll('.view-tab')).map((c: any) => c.textContent.trim());
    expect(cards).toEqual(['Today 1', 'Next 7 days 2', 'Upcoming 3', 'In progress 1', 'Past 4', 'All meetings 7']);
    expect(fixture.nativeElement.querySelector('a[href="/participants?occurrenceId=1"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.pager')).toBeNull();
  });

  it('sends the chosen view, status and dates to the server and starts again at page 1', () => {
    next().flush(page([meeting(1, 'Scheduled', '2026-12-03')], { counts: counts({ overdue: 2 }) })); fixture.detectChanges();
    expect(text()).toContain('Overdue 2');
    const c = fixture.componentInstance;
    c.page.set(3); (Array.from(fixture.nativeElement.querySelectorAll('.view-tab')) as HTMLButtonElement[]).find(b => b.textContent?.includes('Past'))!.click();
    let request = next(); expect(request.request.params.get('view')).toBe('past'); expect(request.request.params.get('page')).toBe('1');
    request.flush(page([], { view: 'past' }));
    c.setStatus('Completed'); request = next(); expect(request.request.params.get('status')).toBe('Completed'); request.flush(page([]));
    c.setFrom('2026-11-01'); c.setTo('2026-11-30');
    const [fromOnly, both] = http.match(r => r.url === url);
    expect(fromOnly.cancelled).toBe(true); // The newer request replaces it.
    expect(both.request.params.get('from')).toBe('2026-11-01'); expect(both.request.params.get('to')).toBe('2026-11-30');
    both.flush(page([])); fixture.detectChanges();
    expect(text()).toContain('No matching meetings');
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(b => b.textContent === 'Clear filters')!.click();
    request = next(); expect(['status', 'from', 'to', 'search'].map(k => request.request.params.has(k))).toEqual([false, false, false, false]);
    request.flush(page([]));
  });

  it('waits for typing to pause before searching, and the newest request wins', () => {
    vi.useFakeTimers();
    next().flush(page([]));
    const c = fixture.componentInstance;
    c.onSearch('dock'); c.onSearch('dock 7'); vi.advanceTimersByTime(299); http.expectNone(r => r.url === url);
    vi.advanceTimersByTime(1);
    const first = next(); expect(first.request.params.get('search')).toBe('dock 7');
    c.loadMeetings(); expect(first.cancelled).toBe(true);
    next().flush(page([meeting(9, 'Scheduled', '2026-12-09')]));
    expect(c.items().map(m => m.meetingOccurrenceId)).toEqual([9]);
  });

  it('pages through long lists without loading every meeting', () => {
    next().flush(page(Array.from({ length: 20 }, (_, i) => meeting(i + 1, 'Scheduled', '2026-12-10')), { total: 45 })); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.pager').textContent).toContain('Showing 1–20 of 45');
    expect(text()).toContain('Page 1 of 3');
    (Array.from(fixture.nativeElement.querySelectorAll('.pager button')) as HTMLButtonElement[]).find(b => b.textContent === 'Next')!.click();
    const request = next(); expect(request.request.params.get('page')).toBe('2');
    request.flush(page([meeting(21, 'Scheduled', '2026-12-11')], { total: 45, page: 2 })); fixture.detectChanges();
    expect(text()).toContain('Showing 21–21 of 45'); expect(fixture.componentInstance.page()).toBe(2);
  });

  it('shows a recoverable error, then recovers on Refresh', () => {
    next().flush('Unavailable', { status: 503, statusText: 'Unavailable' }); fixture.detectChanges();
    expect(fixture.componentInstance.errorMessage()).toContain('Refresh');
    fixture.componentInstance.loadMeetings(); next().flush(page([]));
    expect(fixture.componentInstance.errorMessage()).toBe(''); expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('guides an unassigned employee without linking to restricted planning screens', () => {
    next().flush(page([], { counts: counts({ today: 0, week: 0, upcoming: 0, active: 0, past: 0, all: 0 }) })); fixture.detectChanges();
    expect(text()).toContain('Your organizer will add you');
    expect(fixture.nativeElement.querySelector('a[href="/meetings"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/plan-meeting"]')).toBeNull();
  });

  it('shows a short how-it-works guide that can be hidden and brought back', () => {
    localStorage.clear();
    next().flush(page([])); fixture.detectChanges();
    const guide = () => (fixture.nativeElement as HTMLElement).querySelector('.guide');
    expect(guide()?.textContent).toContain('Get invited'); // Not a planner in this test.
    expect(guide()?.querySelector('a[href="/plan-meeting"]')).toBeNull();
    (guide()!.querySelector('.guide-close') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(guide()).toBeNull();
    expect(Object.keys(localStorage).some(k => k.startsWith('safetymeet.guide.hidden.'))).toBe(true);
    (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find(b => b.textContent?.trim() === 'How it works')!.click();
    fixture.detectChanges(); expect(guide()).not.toBeNull();
  });

  it('keeps the date range folded away until asked for', () => {
    next().flush(page([])); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#meeting-from')).toBeNull();
    (fixture.nativeElement.querySelector('.dates-toggle') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#meeting-from')).not.toBeNull();
  });
});
