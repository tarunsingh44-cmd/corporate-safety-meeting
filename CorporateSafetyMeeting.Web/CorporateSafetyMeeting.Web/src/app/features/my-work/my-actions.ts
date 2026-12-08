import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { MyActionItem, MyWorkPage, MyWorkService, WorkCounts, WorkNotice } from '../../core/services/my-work.service';
import { MeetingActionsService } from '../../core/services/meeting-actions.service';
import { localClock } from '../../core/local-clock';

const working = (a: MyActionItem) => ['Open', 'In Progress'].includes(a.view.item.statusName) && !a.view.item.closedOn;

// Everything assigned to the signed-in employee from every meeting, plus their updates (new assignments,
// overdue reminders, approved minutes). Starting and completing work uses the normal action transitions.
@Component({ selector: 'app-my-actions', standalone: false, templateUrl: './my-actions.html', styleUrl: './my-actions.css' })
export class MyActionsPage implements OnInit {
  private readonly api = inject(MyWorkService);
  private readonly actions = inject(MeetingActionsService);
  private readonly counts = inject(WorkCounts);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);

  readonly page = signal<MyWorkPage | null>(null);
  readonly notices = signal<WorkNotice[]>([]);
  readonly nextBeforeId = signal<number | null>(null);
  readonly unread = signal(0);
  readonly loading = signal(false);
  readonly busy = signal<number | 'notices' | null>(null);
  readonly error = signal('');
  readonly success = signal('');
  readonly tab = signal<'todo' | 'done'>('todo');
  readonly completing = signal<number | null>(null);
  note = '';

  readonly todo = computed(() => (this.page()?.actions ?? []).filter(working));
  readonly done = computed(() => (this.page()?.actions ?? []).filter(a => !working(a)));
  readonly overdue = computed(() => this.todo().filter(a => a.view.isOverdue).length);
  readonly shown = computed(() => this.tab() === 'todo' ? this.todo() : this.done());

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true); this.error.set('');
    this.api.page().pipe(takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false))).subscribe({
      next: r => {
        if (!r.success || !r.data) { this.error.set(r.message || 'Unable to load your action items.'); return; }
        this.page.set(r.data); this.notices.set(r.data.notices); this.nextBeforeId.set(r.data.nextBeforeId); this.unread.set(r.data.unreadNotices);
      },
      error: e => this.error.set(this.message(e, 'Unable to load your action items. Use Refresh to retry.')),
    });
  }

  start(entry: MyActionItem): void { this.transition(entry, 'start', '', 'Marked as in progress.'); }
  openComplete(entry: MyActionItem): void {
    this.completing.set(entry.view.item.meetingActionItemId); this.note = ''; this.error.set(''); this.success.set('');
    setTimeout(() => document.getElementById('complete-note-' + entry.view.item.meetingActionItemId)?.focus());
  }
  complete(entry: MyActionItem): void {
    if (!this.note.trim()) { this.error.set('Describe what was done before marking the action complete.'); return; }
    this.transition(entry, 'complete', this.note.trim(), 'Action completed. The organizer can see your note.');
  }
  private transition(entry: MyActionItem, action: 'start' | 'complete', note: string, done: string): void {
    if (this.busy() !== null) return;
    this.busy.set(entry.view.item.meetingActionItemId); this.error.set(''); this.success.set('');
    this.actions.transition(entry.view.item, action, note).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(null))).subscribe({
      next: r => {
        if (!r.success) { this.error.set(r.message || 'Unable to update the action.'); return; }
        this.completing.set(null); this.success.set(done); this.load(); this.counts.refresh(true);
      },
      error: e => this.error.set(this.message(e, 'Unable to update the action. Refresh and try again.')),
    });
  }

  // ---- Updates ----
  noticeTitle(n: WorkNotice): string {
    switch (n.kind) {
      case 'ActionAssigned': return `${n.fromName ?? 'An organizer'} assigned you an action`;
      case 'ActionOverdue': return 'Your action is overdue';
      default: return 'Meeting minutes approved';
    }
  }
  openNotice(n: WorkNotice): void {
    const target = n.kind === 'MinutesApproved' ? ['/meeting-minutes', n.meetingOccurrenceId] : ['/meeting-actions', n.meetingOccurrenceId];
    if (n.readOn) { void this.router.navigate(target); return; }
    this.api.read(n.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => { this.counts.refresh(true); void this.router.navigate(target); },
      error: () => void this.router.navigate(target),
    });
  }
  readAll(): void {
    if (this.busy() !== null) return;
    this.busy.set('notices');
    this.api.readAll().pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(null))).subscribe({
      next: r => {
        const now = new Date().toISOString();
        this.notices.update(list => list.map(n => n.readOn ? n : { ...n, readOn: now })); this.unread.set(0);
        this.success.set(r.message); this.counts.refresh(true);
      },
      error: e => this.error.set(this.message(e, 'Unable to mark updates as read.')),
    });
  }
  moreNotices(): void {
    const before = this.nextBeforeId();
    if (!before || this.busy() !== null) return;
    this.busy.set('notices');
    this.api.notices(before).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(null))).subscribe({
      next: r => { if (r.success && r.data) { this.notices.update(list => [...list, ...r.data!.items]); this.nextBeforeId.set(r.data.nextBeforeId); } },
      error: e => this.error.set(this.message(e, 'Unable to load older updates.')),
    });
  }

  dueText(date: string | null): string {
    if (!date) return 'No due date';
    return 'Due ' + new Date(date + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  meetingDate(value: string): string { return new Date(value.slice(0, 10) + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
  when(value: string | null): string { return localClock(value, ''); }

  private message(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 0) return 'Unable to reach the server. Check your connection and retry.';
    const body = error.error;
    const raw = !body?.errors ? [] : Array.isArray(body.errors) ? body.errors : typeof body.errors === 'object' ? Object.values(body.errors).flat() : [];
    return raw.filter((x: unknown) => typeof x === 'string').join(' ') || body?.message || fallback;
  }
}
