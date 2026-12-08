import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize, map } from 'rxjs';
import { MeetingAttendanceService } from '../../../core/services/meeting-attendance.service';
import { AttendanceReview, AttendanceReviewPerson, AttendanceCorrectionRequest, AttendanceCorrectionHistoryPage } from '../../../core/models/attendance-review.model';

@Component({ selector: 'app-meeting-attendance', standalone: false, templateUrl: './meeting-attendance.html', styleUrl: './meeting-attendance.css' })
export class MeetingAttendancePage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(MeetingAttendanceService);
  private readonly destroy = inject(DestroyRef);
  private request?: Subscription;
  private mutation?: Subscription;
  private historyRequest?: Subscription;
  private id: number | null = null;
  readonly review = signal<AttendanceReview | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly search = signal('');
  readonly filter = signal('all');
  readonly editing = signal<AttendanceReviewPerson | null>(null);
  readonly withdrawing = signal(false);
  readonly saving = signal(false);
  readonly editError = signal('');
  readonly success = signal('');
  readonly historyPerson = signal<number | null>(null);
  readonly history = signal<AttendanceCorrectionHistoryPage | null>(null);
  readonly historyLoading = signal(false);
  readonly historyError = signal('');
  draft: AttendanceCorrectionRequest = this.blankDraft();
  readonly people = computed(() => {
    const query = this.search().trim().toLocaleLowerCase();
    return (this.review()?.people ?? []).filter(person =>
      (!query || `${person.employeeName} ${person.employeeCode}`.toLocaleLowerCase().includes(query)) &&
      (this.filter() === 'all' || this.filter() === 'recorded' && person.records.length > 0 ||
       this.filter() === 'not-recorded' && person.records.length === 0 || this.filter() === 'needs-review' && (person.needsReview || person.correction?.sourceChanged) ||
       this.filter() === 'reviewed' && person.correction?.state === 'Approved' && !person.correction.sourceChanged));
  });
  readonly trackPerson = (_: number, person: AttendanceReviewPerson) => person.employeeId;
  // Roll call during the meeting for hosts and the organizer; reviewing everyone after it for the organizer.
  readonly rollCallMode = computed<'live' | 'review' | null>(() => {
    const current = this.review();
    return !current ? null : current.canCorrect ? 'review' : current.statusName === 'Active' && current.canReviewAll ? 'live' : null;
  });
  rollCallSaved(message: string): void { this.success.set(message); this.load(); }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params => {
      this.mutation?.unsubscribe(); this.resetPanels(); this.success.set('');
      this.request?.unsubscribe(); this.review.set(null); this.search.set(''); this.filter.set('all'); this.error.set('');
      const id = Number(params.get('id')); this.id = Number.isSafeInteger(id) && id > 0 ? id : null;
      if (this.id === null) { this.loading.set(false); this.error.set('Invalid meeting. Open attendance from the meeting details.'); return; }
      this.load();
    });
  }
  refresh(): void { if (!this.loading() && !this.saving() && this.id !== null) { this.success.set(''); this.load(); } }
  // Reloads keep the current content on screen (no blank page, no jump to the top); a failed reload clears it.
  private load(): void {
    this.resetPanels();
    this.request?.unsubscribe(); this.loading.set(true); this.error.set('');
    this.request = this.service.review(this.id!).pipe(
      map(response => {
        if (!response.success || !response.data || !Array.isArray(response.data.people)) throw new Error(response.message || 'Unable to load attendance.');
        return response.data;
      }), takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false))
    ).subscribe({ next: data => this.review.set(data), error: error => { this.review.set(null); this.error.set(
      error.status === 403 || error.status === 404 ? 'This meeting is unavailable or your access has changed.' :
        error.error?.message || error.message || 'Unable to load attendance. Use Refresh to retry.'); } });
  }
  private blankDraft(): AttendanceCorrectionRequest { return { version: null, sourceToken: '', reason: '', confirmed: false, attendanceStatusId: null, durationMinutes: null }; }
  private resetPanels(): void {
    this.editing.set(null); this.editError.set(''); this.draft = this.blankDraft();
    this.historyRequest?.unsubscribe(); this.historyPerson.set(null); this.history.set(null); this.historyError.set('');
  }
  edit(person: AttendanceReviewPerson, withdraw = false): void {
    if (!this.review()?.canCorrect || !person.sourceToken || this.saving()) return;
    this.editing.set(person); this.withdrawing.set(withdraw); this.editError.set(''); this.success.set('');
    this.draft = { version: person.correction?.version ?? null, sourceToken: person.sourceToken, reason: '', confirmed: false,
      attendanceStatusId: person.correction?.attendanceStatusId ?? null, durationMinutes: person.correction?.durationMinutes ?? null };
  }
  cancelEdit(): void { if (!this.saving()) { this.editing.set(null); this.editError.set(''); this.draft = this.blankDraft(); } }
  hasDuration(): boolean { return ['Present', 'Late'].includes(this.review()?.correctionStatuses?.find(s => s.attendanceStatusId === this.draft.attendanceStatusId)?.statusName ?? ''); }
  statusChanged(): void { if (!this.hasDuration()) this.draft.durationMinutes = null; }
  save(): void {
    const person = this.editing(); if (!person || !this.review()?.canCorrect || this.saving()) return;
    const minutes = this.draft.durationMinutes;
    if (!this.draft.confirmed || !this.draft.reason.trim() || this.draft.reason.trim().length > 500 ||
      !this.withdrawing() && (!this.draft.attendanceStatusId || minutes !== null && (!Number.isInteger(minutes) || minutes < 0 || minutes > (this.review()?.maxDurationMinutes ?? 0)))) {
      this.editError.set('Choose a status, enter a reason, check any duration against the meeting length and confirm your review.'); return;
    }
    this.saving.set(true); this.editError.set('');
    this.mutation = this.service.save(this.id!, person.employeeId, { ...this.draft, reason: this.draft.reason.trim() }, this.withdrawing()).pipe(
      map(response => { if (!response.success || !response.data) throw new Error(response.message || 'Unable to save attendance.'); return response; }),
      takeUntilDestroyed(this.destroy), finalize(() => this.saving.set(false))
    ).subscribe({ next: response => { this.success.set(response.message || 'Reviewed attendance saved.'); this.load(); }, error: error => {
      const message = error.error?.message || error.message || 'Unable to save attendance.';
      if ([401,403,404,409].includes(error.status)) { this.resetPanels(); this.review.set(null); this.error.set(message + ' Refresh attendance before continuing.'); }
      else this.editError.set(message);
    } });
  }
  showHistory(person: AttendanceReviewPerson, more = false): void {
    if (this.historyLoading()) return;
    const previous = more ? this.history() : null;
    this.historyPerson.set(person.employeeId); this.history.set(previous); this.historyError.set(''); this.historyLoading.set(true);
    this.historyRequest = this.service.history(this.id!, person.employeeId, previous?.nextBeforeId).pipe(
      map(response => { if (!response.success || !response.data) throw new Error(response.message || 'Unable to load history.'); return response.data; }),
      takeUntilDestroyed(this.destroy), finalize(() => this.historyLoading.set(false))
    ).subscribe({ next: data => this.history.set({ ...data, items: [...(previous?.items ?? []), ...data.items] }), error: error => {
      if ([401,403,404].includes(error.status)) { this.resetPanels(); this.review.set(null); this.error.set('Attendance access changed. Refresh before continuing.'); }
      else this.historyError.set(error.error?.message || error.message || 'Unable to load history.');
    } });
  }
  clock(value: string | null): string { return value ? value.replace('T', ' ').slice(0, 19) : 'Not recorded'; }
  minutes(value: number | null): string { return value === null ? 'Duration not recorded' : value === 0 ? 'Under 1 min' : `${value} min`; }
  seconds(value: number): string { return `${Math.floor(value / 60)}m ${value % 60}s`; }
  reason(value: string | null): string {
    const reasons: Record<string, string> = { Left: 'Left room', Disconnected: 'Connection ended', MeetingEnded: 'Meeting ended', ConnectionClosed: 'Room session closed' };
    return value ? reasons[value] ?? 'Visit closed' : 'In progress';
  }
}
