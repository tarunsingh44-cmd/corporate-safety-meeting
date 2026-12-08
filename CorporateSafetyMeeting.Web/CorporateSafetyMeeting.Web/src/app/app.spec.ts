import { TestBed } from '@angular/core/testing';
import { RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { App } from './app';
import { AuthService } from './core/services/auth.service';
import { WorkCounts } from './core/services/my-work.service';
import { AccessNotice } from './core/access-notice';
import { signal, WritableSignal } from '@angular/core';

describe('App', () => {
  let user: WritableSignal<{employeeName: string; role: string; mustChangePassword: boolean; employeeId?: number}>;
  let counts: { values: WritableSignal<any>; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; refresh: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    user = signal({ employeeName: 'Test owner', role: 'Administrator', mustChangePassword: false, employeeId: 31 });
    counts = { values: signal(null), start: vi.fn(), stop: vi.fn(), refresh: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [
        CommonModule,
        RouterModule.forRoot([])
      ],
      providers: [{ provide: WorkCounts, useValue: counts }, { provide: AuthService, useValue: { user, canPlan: () => ['Administrator', 'Organizer'].includes(user().role), isAdministrator: () => user().role === 'Administrator' } }],
      declarations: [
        App
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('provides navigation to the meeting workflows', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const links = Array.from(compiled.querySelectorAll('nav a')).map(link => link.getAttribute('href'));
    // A short menu: the Plan a meeting button, workspace pages, one Meeting setup entry for the four setup pages, then administration.
    expect(links).toEqual(['/plan-meeting', '/dashboard', '/inbox', '/my-actions', '/chat', '/incidents', '/meetings', '/insights', '/employees', '/accounts', '/facilities']);
  });
  it('shows only the assigned-work entry points to ordinary employees', () => {
    user.set({ employeeName: 'Mira', role: 'Employee', mustChangePassword: false });
    const fixture = TestBed.createComponent(App); fixture.detectChanges();
    expect(Array.from(fixture.nativeElement.querySelectorAll('nav a'), (a: any) => a.getAttribute('href'))).toEqual(['/dashboard', '/inbox', '/my-actions', '/chat', '/incidents']);
  });
  it('keeps the action and inbox badges up to date while signed in', () => {
    const fixture = TestBed.createComponent(App); fixture.detectChanges();
    expect(counts.start).toHaveBeenCalled();
    counts.values.set({ openActions: 3, overdueActions: 1, unreadNotices: 2, unreadInbox: 120 }); fixture.detectChanges();
    const actions = fixture.nativeElement.querySelector('a[href="/my-actions"] .nav-badge');
    expect(actions.textContent).toBe('3'); expect(actions.classList).toContain('warn');
    expect(actions.getAttribute('aria-label')).toBe('3 open action items, 1 overdue, 2 new updates');
    expect(fixture.nativeElement.querySelector('a[href="/inbox"] .nav-badge').textContent).toBe('99+');
    counts.values.set({ openActions: 0, overdueActions: 0, unreadNotices: 1, unreadInbox: 0 }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/my-actions"] .nav-badge').textContent).toBe('new');
    expect(fixture.nativeElement.querySelector('a[href="/inbox"] .nav-badge')).toBeNull();
    user.set({ employeeName: 'New account', role: 'Administrator', mustChangePassword: true, employeeId: 31 }); fixture.detectChanges();
    expect(counts.stop).toHaveBeenCalled();
  });
  it('explains a redirect from a page the role cannot open, until it is dismissed', () => {
    const fixture = TestBed.createComponent(App); fixture.detectChanges();
    const notice = TestBed.inject(AccessNotice);
    notice.deny('/employees?x=1', ['Administrator'], '/dashboard'); fixture.detectChanges();
    const banner = fixture.nativeElement.querySelector('.access-notice');
    expect(banner.textContent).toContain('Employees is available to administrators only, so you were taken to Overview.');
    notice.navigated('/dashboard'); expect(notice.message()).not.toBe('');
    banner.querySelector('button').click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.access-notice')).toBeNull();
    notice.deny('/meetings', ['Administrator', 'Organizer'], '/dashboard'); expect(notice.message()).toContain('administrators and organizers');
    notice.navigated('/inbox'); expect(notice.message()).toBe('');
  });
  it('hides all workspace shortcuts while a password change is required', () => {
    user.set({ employeeName: 'New account', role: 'Administrator', mustChangePassword: true });
    const fixture = TestBed.createComponent(App); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('nav a')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/account"]')).toBeTruthy();
  });
});
