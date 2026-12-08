import { localClock } from '../../../core/local-clock';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, finalize, forkJoin, interval, map } from 'rxjs';
import { MeetingOccurrenceService } from '../../../core/services/meeting-occurrence.service';
import { MeetingOccurrence, MeetingLifecycleAction, MeetingLifecycleEvent } from '../../../core/models/meeting-occurrence.model';
import { ApiResponse } from '../../../core/models/api-response.model';

@Component({ selector: 'app-meeting-details', standalone: false, templateUrl: './meeting-details.html', styleUrl: './meeting-details.css' })
export class MeetingDetails implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(MeetingOccurrenceService);
  private readonly destroyRef = inject(DestroyRef);
  private loadRequest?: Subscription;
  private id: number | null = null;
  private contextVersion = 0;
  readonly meeting = signal<MeetingOccurrence | null>(null);
  readonly history = signal<MeetingLifecycleEvent[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly ready = signal(false);
  readonly busy = computed(() => this.loading() || this.saving());
  readonly errorMessage = signal('');
  readonly formError = signal('');
  readonly successMessage = signal('');
  readonly action = signal<MeetingLifecycleAction | null>(null);
  readonly actionTitle = computed(() => ({ start: 'Start meeting', end: 'End meeting', cancel: 'Cancel meeting', reschedule: 'Reschedule meeting' })[this.action() ?? 'start']);
  readonly actionDescription = computed(() => ({
    start: 'Use this when your meeting begins. The actual start time will be recorded.',
    end: 'This completes the meeting and closes open attendance records. Completed meetings cannot be restarted or rescheduled.',
    cancel: 'Cancel this occurrence and keep its history. A cancelled meeting cannot be restarted or rescheduled.',
    reschedule: 'Change this occurrence only. Enter the new times in the time zone shown on each field.'
  })[this.action() ?? 'start']);
  form = { start: '', end: '', location: '', reason: '' };

  // While a meeting is upcoming or in progress the page checks quietly every 20 seconds, so a host's Start or End,
  // or the start window opening, shows up without pressing Refresh. Nothing changes while a form is open.
  static readonly checkMs = 20_000;
  private quietCheck(): void {
    const id = this.id, current = this.meeting(), version = this.contextVersion;
    if (id === null || !current || !this.ready() || this.busy() || this.action() || document.hidden ||
      !['Draft', 'Scheduled', 'Active'].includes(current.statusName ?? '')) return;
    this.service.getById(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        const latest = response.data;
        if (!response.success || !latest || version !== this.contextVersion || this.busy() || this.action()) return;
        if (latest.statusName === current.statusName && latest.modifiedOn === current.modifiedOn &&
          (latest.allowedActions ?? []).join() === (current.allowedActions ?? []).join() && latest.isOverdue === current.isOverdue) return;
        this.meeting.set(latest);
        this.service.getHistory(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: history => { if (history.success && Array.isArray(history.data) && version === this.contextVersion) this.history.set(history.data); },
          error: () => {},
        });
      },
      error: () => {},
    });
  }

  ngOnInit(): void {
    interval(MeetingDetails.checkMs).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.quietCheck());
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.contextVersion++; this.loadRequest?.unsubscribe(); this.meeting.set(null); this.history.set([]);
      this.action.set(null); this.ready.set(false); this.successMessage.set(''); this.formError.set(''); this.errorMessage.set('');
      const id = Number(params.get('id'));
      this.id = Number.isSafeInteger(id) && id > 0 ? id : null;
      if (this.id === null) { this.errorMessage.set('Invalid meeting occurrence ID.'); return; }
      this.load();
    });
  }

  refresh(): void { if (!this.busy() && !this.action()) this.load(); }
  // Reloads keep the current content on screen (no blank page, no jump to the top); a failed reload clears it.
  private load(): void {
    if (this.id === null) return;
    this.loadRequest?.unsubscribe(); this.loading.set(true); this.errorMessage.set('');
    this.loadRequest = forkJoin({ meeting: this.service.getById(this.id), history: this.service.getHistory(this.id) }).pipe(
      map(result => {
        if (!result.meeting.success || !result.meeting.data) throw new Error(result.meeting.message || 'Meeting not found.');
        if (!result.history.success || !Array.isArray(result.history.data)) throw new Error(result.history.message || 'Unable to load meeting activity.');
        return result;
      }), takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))
    ).subscribe({
      next: result => { this.meeting.set(result.meeting.data); this.history.set(result.history.data!); this.ready.set(true); },
      error: error => { this.ready.set(false); this.errorMessage.set(error.error?.message || error.message || 'Unable to load meeting details. Use Refresh to retry.'); }
    });
  }

  can(action: MeetingLifecycleAction): boolean { return this.ready() && !this.busy() && !!this.meeting()?.allowedActions?.includes(action); }
  openAction(action: MeetingLifecycleAction): void {
    if (!this.can(action) || this.action()) return;
    const meeting = this.meeting()!;
    this.form = { start: meeting.scheduledStartDateTime.slice(0, 19), end: meeting.scheduledEndDateTime.slice(0, 19), location: meeting.physicalLocation ?? '', reason: '' };
    this.formError.set(''); this.successMessage.set(''); this.action.set(action);
  }
  closeAction(): void { if (!this.saving()) { this.action.set(null); this.formError.set(''); } }

  submit(): void {
    const action = this.action(); const meeting = this.meeting();
    if (!action || !meeting || !this.can(action)) return;
    this.formError.set('');
    if (action === 'cancel' && (!this.form.reason.trim() || this.form.reason.length > 500)) {
      this.formError.set('Enter a cancellation reason of 1 to 500 characters.'); return;
    }
    if (action === 'reschedule') {
      const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
      if (!local.test(this.form.start) || !local.test(this.form.end) || this.form.end <= this.form.start) {
        this.formError.set('Enter both local times with the end later than the start.'); return;
      }
      if (this.form.location.length > 300) { this.formError.set('Location cannot exceed 300 characters.'); return; }
    }
    const requests: Record<MeetingLifecycleAction, () => Observable<ApiResponse<null>>> = {
      start: () => this.service.startMeeting(meeting.meetingOccurrenceId),
      end: () => this.service.endMeeting(meeting.meetingOccurrenceId),
      cancel: () => this.service.cancelMeeting(meeting.meetingOccurrenceId, this.form.reason.trim()),
      reschedule: () => this.service.rescheduleMeeting(meeting.meetingOccurrenceId, this.form.start, this.form.end, this.form.location.trim() || null)
    };
    const version = this.contextVersion;
    this.saving.set(true);
    requests[action]().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false))).subscribe({
      next: response => {
        if (version !== this.contextVersion) return;
        if (!response.success) { this.formError.set(response.message || 'Unable to update the meeting.'); return; }
        this.action.set(null); this.successMessage.set(response.message || 'Meeting updated.'); this.load();
      },
      error: error => {
        if (version !== this.contextVersion) return;
        this.formError.set(error.error?.message || 'Unable to update the meeting. Please try again.');
        // A conflict means another request/state may have won. Keep input but refresh eligibility/history.
        if (error.status === 409) this.load();
      }
    });
  }

  // One click for the host: start the meeting and go straight into the room, which then joins automatically.
  startAndJoin(): void {
    const meeting = this.meeting();
    if (!meeting || !this.can('start') || this.action()) return;
    const version = this.contextVersion;
    this.saving.set(true); this.errorMessage.set(''); this.successMessage.set('');
    this.service.startMeeting(meeting.meetingOccurrenceId).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false))).subscribe({
      next: response => {
        if (version !== this.contextVersion) return;
        if (!response.success) { this.errorMessage.set(response.message || 'Unable to start the meeting.'); return; }
        void this.router.navigate(['/meeting-room', meeting.meetingOccurrenceId], { queryParams: { join: 1 } });
      },
      error: error => {
        if (version !== this.contextVersion) return;
        this.load(); // Refreshes eligibility; set the explanation after, as loading clears old messages.
        this.errorMessage.set(error.error?.message || 'Unable to start the meeting. Please try again.');
      }
    });
  }

  // When a scheduled meeting cannot be started yet, the local time from which it can be.
  startOpens(meeting: MeetingOccurrence): string | null {
    const from = meeting.startAvailableFromUtc;
    if (meeting.statusName !== 'Scheduled' || meeting.isOverdue || meeting.allowedActions?.includes('start') || !from) return null;
    return Date.parse(from) > Date.now() ? localClock(from) : null;
  }
  /** Where the meeting is in its journey: prepare (planned), meet (in progress) or follow up (finished). Null when cancelled. */
  stageOf(meeting: { statusName: string }): 'prepare' | 'meet' | 'followup' | null {
    return meeting.statusName === 'Active' ? 'meet' : meeting.statusName === 'Completed' || meeting.statusName === 'Closed' ? 'followup'
      : meeting.statusName === 'Cancelled' ? null : 'prepare';
  }
  /** A stage before the current one is shown as done. */
  stageDone(meeting: { statusName: string }, stage: 'prepare' | 'meet'): boolean {
    const now = this.stageOf(meeting);
    return stage === 'prepare' ? now === 'meet' || now === 'followup' : now === 'followup';
  }
  clock(value: string | null | undefined): string { return value ? value.replace('T', ' ').slice(0, 19) : 'Not recorded'; }
}
