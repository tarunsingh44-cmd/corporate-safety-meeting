import { AuthService } from '../../core/services/auth.service';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize } from 'rxjs';
import { MeetingOccurrenceService } from '../../core/services/meeting-occurrence.service';
import { MeetingOccurrence, MeetingOverviewPage, MeetingOverviewView } from '../../core/models/meeting-occurrence.model';

const pad = (n: number) => String(n).padStart(2, '0');
/** The browser's calendar date (YYYY-MM-DD), so "today" matches what the person sees. */
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

export const OVERVIEW_VIEWS: { key: MeetingOverviewView; label: string; hint: string }[] = [
  { key: 'today', label: 'Today', hint: 'Meetings scheduled for today.' },
  { key: 'week', label: 'Next 7 days', hint: 'Today and the next six days, soonest first.' },
  { key: 'upcoming', label: 'Upcoming', hint: 'In-progress meetings first, then everything from today on.' },
  { key: 'active', label: 'In progress', hint: 'Meetings that have started and not yet ended.' },
  { key: 'overdue', label: 'Overdue', hint: 'The time passed without the meeting starting: reschedule or cancel it.' },
  { key: 'past', label: 'Past', hint: 'Earlier meetings, newest first.' },
  { key: 'all', label: 'All meetings', hint: 'Everything: in progress, then upcoming, then past meetings.' }
];

// The Overview asks the server for one page at a time (20 meetings) with counts per view, so it stays quick however
// many meetings pile up over the years. Filters and the page are sent to the server; nothing is filtered here.
@Component({ selector: 'app-dashboard', standalone: false, templateUrl: './dashboard.html', styleUrl: './dashboard.css' })
export class Dashboard implements OnInit {
  readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly service = inject(MeetingOccurrenceService);
  readonly pageSize = 20;
  readonly data = signal<MeetingOverviewPage | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly view = signal<MeetingOverviewView>('upcoming');
  readonly status = signal('');
  readonly search = signal('');
  readonly from = signal('');
  readonly to = signal('');
  readonly page = signal(1);
  /** The From/To date fields fold away until needed. */
  readonly showDates = signal(false);
  /** The getting-started guide, until the person hides it (remembered per person in this browser). */
  readonly showGuide = signal(true);
  private request?: Subscription;
  private searchTimer?: ReturnType<typeof setTimeout>;

  readonly firstName = computed(() => this.auth.user()?.employeeName?.trim().split(/\s+/)[0] || 'there');
  readonly items = computed(() => this.data()?.items ?? []);
  readonly featuredMeeting = computed(() => this.data()?.featured ?? null);
  readonly hasMeetings = computed(() => (this.data()?.counts.all ?? 0) > 0);
  readonly filtered = computed(() => !!(this.status() || this.search().trim() || this.from() || this.to()));
  readonly views = computed(() => OVERVIEW_VIEWS.filter(v => v.key !== 'overdue' || this.count('overdue') > 0 || this.view() === 'overdue'));
  readonly hint = computed(() => OVERVIEW_VIEWS.find(v => v.key === this.view())?.hint ?? '');
  readonly pages = computed(() => { const d = this.data(); return d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1; });
  readonly range = computed(() => {
    const d = this.data(); if (!d || !d.total) return '';
    const first = (d.page - 1) * d.pageSize + 1; return `${first}–${first + d.items.length - 1} of ${d.total}`;
  });
  // Consecutive meetings share a heading (In progress, Today, Tomorrow, This week, Later, Last 7 days, Earlier).
  readonly groups = computed(() => {
    const today = this.data()?.today ?? localDate(); const groups: { label: string; items: MeetingOccurrence[] }[] = [];
    for (const meeting of this.items()) {
      const label = this.groupLabel(meeting, today); const last = groups.at(-1);
      if (last?.label === label) last.items.push(meeting); else groups.push({ label, items: [meeting] });
    }
    return groups;
  });
  readonly trackMeeting = (_: number, item: MeetingOccurrence) => item.meetingOccurrenceId;

  ngOnInit(): void {
    this.showGuide.set(this.readGuidePreference());
    this.loadMeetings();
  }

  hideGuide(): void { this.showGuide.set(false); this.writeGuidePreference(true); }
  openGuide(): void { this.showGuide.set(true); this.writeGuidePreference(false); }
  private guideKey(): string { return 'safetymeet.guide.hidden.' + (this.auth.user()?.employeeId ?? 'anyone'); }
  private readGuidePreference(): boolean { try { return localStorage.getItem(this.guideKey()) !== '1'; } catch { return true; } }
  private writeGuidePreference(hidden: boolean): void { try { if (hidden) localStorage.setItem(this.guideKey(), '1'); else localStorage.removeItem(this.guideKey()); } catch { /* private mode */ } }

  count(view: MeetingOverviewView): number { return this.data()?.counts[view] ?? 0; }

  loadMeetings(): void {
    this.request?.unsubscribe(); // The latest filters win; an older, slower answer is ignored.
    this.loading.set(true); this.errorMessage.set('');
    this.request = this.service.overview({ view: this.view(), status: this.status(), search: this.search().trim(), from: this.from(), to: this.to(),
      page: this.page(), pageSize: this.pageSize, today: localDate() })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))).subscribe({
        next: response => {
          if (response.success && response.data) { this.data.set(response.data); this.page.set(response.data.page); }
          else this.errorMessage.set(response.message || 'Unable to load meetings.');
        },
        error: () => this.errorMessage.set('Unable to load meetings. Check the API connection and try Refresh.')
      });
  }

  setView(view: MeetingOverviewView): void { this.view.set(view); this.reload(); }
  setStatus(status: string): void { this.status.set(status); this.reload(); }
  setFrom(value: string): void { this.from.set(value ?? ''); this.reload(); }
  setTo(value: string): void { this.to.set(value ?? ''); this.reload(); }
  onSearch(text: string): void {
    this.search.set(text); clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.reload(), 300);
  }
  clearFilters(): void { clearTimeout(this.searchTimer); this.status.set(''); this.search.set(''); this.from.set(''); this.to.set(''); this.showDates.set(false); this.reload(); }
  toggleDates(): void {
    if (this.showDates() && (this.from() || this.to())) { this.from.set(''); this.to.set(''); this.reload(); }
    this.showDates.update(v => !v);
  }
  goTo(page: number): void {
    this.page.set(Math.min(Math.max(1, page), this.pages())); this.loadMeetings();
    document.getElementById('meetings-heading')?.scrollIntoView?.({ block: 'start' });
  }

  private reload(): void { this.page.set(1); this.loadMeetings(); }

  private groupLabel(meeting: MeetingOccurrence, today: string): string {
    if (meeting.statusName === 'Active') return 'In progress';
    const days = dayNumber(meeting.occurrenceDate.slice(0, 10)) - dayNumber(today);
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days > 1) return days <= 6 ? 'This week' : 'Later';
    return days >= -7 ? 'Last 7 days' : 'Earlier';
  }
}
