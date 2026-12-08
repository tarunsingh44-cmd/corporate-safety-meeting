import { Component, HostListener, Injector, afterNextRender, computed, inject, signal, effect, Type } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { ChatAlertState } from './core/services/chat-alert-state';
import { AuthService } from './core/services/auth.service';
import { WorkCounts } from './core/services/my-work.service';
import { AccessNotice } from './core/access-notice';
import { APP_NAME, routeTitle } from './core/page-title';

const SETUP_PAGES = ['/meetings', '/schedules', '/recurrence', '/participants'];
interface NavLink { path: string; label: string; group: 'workspace' | 'plan' | 'admin'; icon: string; matches?: string[]; }

@Component({ selector: 'app-root', templateUrl: './app.html', standalone: false, styleUrl: './app.css' })
export class App {
  readonly auth = inject(AuthService);
  readonly chatAlerts = inject(ChatAlertState);
  readonly alertComponent = signal<Type<unknown> | null>(null);
  private loadAlerts = effect(() => {
    if (this.auth.user()?.employeeId && !this.auth.user()?.mustChangePassword && !this.isGuestPage()) {
      void import('./features/chat-alerts/chat-alert-host').then(m => this.alertComponent.set(m.ChatAlertHost));
    }
  });
  // Badge numbers for My action items and Inbox, refreshed every minute and on navigation while signed in.
  readonly workCounts = inject(WorkCounts);
  readonly accessNotice = inject(AccessNotice);
  private trackCounts = effect(() => {
    if (this.auth.user()?.employeeId && !this.auth.user()?.mustChangePassword && !this.isGuestPage()) this.workCounts.start();
    else this.workCounts.stop();
  });
  badge(path: string): { text: string; label: string; warn: boolean } | null {
    const counts = this.workCounts.values();
    if (!counts) return null;
    const show = (n: number) => (n > 99 ? '99+' : String(n));
    if (path === '/my-actions' && counts.openActions > 0)
      return { text: show(counts.openActions), warn: counts.overdueActions > 0,
        label: `${counts.openActions} open action items${counts.overdueActions ? ', ' + counts.overdueActions + ' overdue' : ''}${counts.unreadNotices ? ', ' + counts.unreadNotices + ' new updates' : ''}` };
    if (path === '/my-actions' && counts.unreadNotices > 0) return { text: 'new', warn: false, label: `${counts.unreadNotices} new updates` };
    if (path === '/inbox' && counts.unreadInbox > 0) return { text: show(counts.unreadInbox), warn: false, label: `${counts.unreadInbox} unread inbox messages` };
    return null;
  }
  readonly signingOut = signal(false);
  readonly signOutError = signal('');
  signOut(): void {
    if (this.signingOut()) return;
    this.signingOut.set(true); this.signOutError.set('');
    this.auth.logout().subscribe({
      next: () => { this.signingOut.set(false); this.menuOpen.set(false); void this.router.navigate(['/login']); },
      error: error => {
        this.signingOut.set(false);
        if (error.status === 401) { this.auth.clear(); void this.router.navigate(['/login']); }
        else this.signOutError.set('Unable to sign out. Please retry.');
      }
    });
  }
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  readonly menuOpen = signal(false);
  // A short menu named after tasks. The four meeting-setup pages (series, schedules, recurrence, participants) share
  // one entry, "Meeting setup", with numbered steps on the pages themselves; "Plan a meeting" covers most needs.
  readonly links: NavLink[] = [
    { path: '/dashboard', label: 'Overview', group: 'workspace', icon: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z' },
    { path: '/inbox', label: 'Inbox', group: 'workspace', icon: 'M3 4h18v16H3z M3 5l9 7 9-7' },
    { path: '/my-actions', label: 'My action items', group: 'workspace', icon: 'M9 6h11 M9 12h11 M9 18h11 M4 6l1 1 2-2 M4 12l1 1 2-2 M4 18l1 1 2-2' },
    { path: '/chat', label: 'Chat', group: 'workspace', icon: 'M3 3h18v13H9l-6 5z M7 7h10 M7 11h6' },
    { path: '/incidents', label: 'Incidents', group: 'workspace', icon: 'M12 3 2 20h20z M12 10v4 M12 17h.01' },
    { path: '/meetings', label: 'Meeting setup', group: 'plan', matches: SETUP_PAGES, icon: 'M4 5h16v15H4z M8 2v6 M16 2v6 M4 10h16 M8 14h3 M8 17h7' },
    { path: '/insights', label: 'Insights', group: 'plan', icon: 'M4 20V10h4v10M10 20V4h4v16M16 20v-8h4v8' },
    { path: '/employees', label: 'Employees', group: 'admin', icon: 'M4 3h16v18H4z M9 8a3 3 0 1 0 6 0 3 3 0 0 0-6 0 M7 18v-1a5 5 0 0 1 10 0v1' },
    { path: '/accounts', label: 'Employee accounts', group: 'admin', icon: 'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M2 21v-3a5 5 0 0 1 5-5h3 M17 12l5 2v4c0 3-5 5-5 5s-5-2-5-5v-4z' },
    { path: '/facilities', label: 'Facilities & chat', group: 'admin', icon: 'M9 2h6v5H9z M2 17h6v5H2z M16 17h6v5h-6z M12 7v5 M5 17v-5h14v5' }
  ];
  readonly visibleLinks = computed(() => this.auth.user()?.mustChangePassword ? [] : this.links.filter(link =>
    link.group === 'admin' ? this.auth.isAdministrator() : link.group === 'plan' ? this.auth.canPlan() : true));
  readonly navigation = computed(() => [
    { label: 'Workspace', links: this.visibleLinks().filter(link => link.group === 'workspace') },
    { label: 'Meetings', links: this.visibleLinks().filter(link => link.group === 'plan') },
    { label: 'Administration', links: this.visibleLinks().filter(link => link.group === 'admin') }
  ].filter(group => group.links.length));
  readonly canPlan = computed(() => !this.auth.user()?.mustChangePassword && this.auth.canPlan());
  /** "Meeting setup" stays highlighted on all four of its pages. */
  isActive(link: NavLink): boolean {
    const path = this.url().split(/[?#]/)[0];
    return (link.matches ?? [link.path]).some(p => path === p || path.startsWith(p + '/'));
  }
  /** Shown before the page title in the header, e.g. "Meeting setup / Schedules". */
  readonly section = computed(() => SETUP_PAGES.some(p => this.url().startsWith(p)) ? 'Meeting setup' : 'Workspace');
  readonly initials = computed(() => (this.auth.user()?.employeeName ?? '').trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase());
  toggleMenu(): void {
    if (this.menuOpen()) { this.closeMenu(); return; }
    this.menuOpen.set(true);
    afterNextRender(() => { if (this.menuOpen()) document.getElementById('close-navigation')?.focus(); }, { injector: this.injector });
  }
  closeMenu(restoreFocus = true): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (restoreFocus) afterNextRender(() => document.getElementById('open-navigation')?.focus(), { injector: this.injector });
  }
  trapMenuFocus(event: KeyboardEvent): void {
    if (!this.menuOpen() || event.key !== 'Tab') return;
    const items = Array.from(document.querySelectorAll<HTMLElement>('#workspace-navigation a[href], #workspace-navigation button:not(:disabled)'));
    const first = items[0], last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
  @HostListener('window:resize') onResize(): void { if (window.innerWidth > 960) this.closeMenu(false); }
  private readonly url = toSignal(this.router.events.pipe(
    filter(event => event instanceof NavigationEnd), map(() => { this.workCounts.refresh(); this.accessNotice.navigated(this.router.url); return this.router.url; }), startWith(this.router.url)
  ), { initialValue: this.router.url });
  readonly isGuestPage = computed(() => /^\/guest(?:[?#]|$)/.test(this.url()));
  // From the active route's title (app-routing-module.ts); recomputed after every navigation.
  readonly pageTitle = computed(() => { this.url(); return routeTitle(this.router.routerState.snapshot.root) ?? APP_NAME; });
  readonly today = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
}
