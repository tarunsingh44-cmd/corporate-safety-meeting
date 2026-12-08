import { localClock } from '../../../core/local-clock';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Observable, Subscription, finalize, map } from 'rxjs';
import { ApiResponse } from '../../../core/models/api-response.model';
import { MeetingMinutesService, MinutesHistoryEntry, MinutesInput, MinutesPage, MinutesRecord, MinutesRevision } from '../../../core/services/meeting-minutes.service';

@Component({ selector: 'app-meeting-minutes', standalone: false, templateUrl: './meeting-minutes.html', styleUrl: './meeting-minutes.css' })
export class MeetingMinutesPage implements OnInit {
  private readonly service = inject(MeetingMinutesService); private readonly route = inject(ActivatedRoute); private readonly destroy = inject(DestroyRef);
  private id: number | null = null; private context = 0;
  private loadRequest?: Subscription; private writeRequest?: Subscription; private historyRequest?: Subscription; private revisionRequest?: Subscription;
  readonly page = signal<MinutesPage | null>(null); readonly loading = signal(false); readonly saving = signal(false); readonly busy = computed(() => this.loading() || this.saving());
  readonly error = signal(''); readonly success = signal(''); readonly stale = signal(false); readonly editing = signal(false);
  readonly confirmation = signal<'finalize' | 'reopen' | null>(null); reviewed = false; reason = '';
  readonly historyOpen = signal(false); readonly history = signal<MinutesHistoryEntry[]>([]); readonly nextBeforeId = signal<number | null>(null);
  readonly historyLoading = signal(false); readonly historyError = signal(''); readonly revision = signal<MinutesRevision | null>(null); readonly revisionLoading = signal(false);
  readonly fields = [{ key: 'summary', label: 'Summary', hint: 'What was the meeting about?' }, { key: 'discussion', label: 'Discussion', hint: 'Capture the important points raised.' }, { key: 'decision', label: 'Decisions', hint: 'Record what was agreed, or explicitly state that no decisions were made.' }, { key: 'conclusion', label: 'Conclusion', hint: 'Summarize the outcome and next steps.' }] as const;
  form: MinutesInput = this.blank();
  private blank(): MinutesInput { return { meetingOccurrenceId: this.id ?? 0, summary: '', discussion: '', decision: '', conclusion: '' }; }
  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params => {
      this.context++; this.loadRequest?.unsubscribe(); this.writeRequest?.unsubscribe(); this.clearHistory(); this.loading.set(false); this.saving.set(false);
      this.page.set(null); this.editing.set(false); this.confirmation.set(null); this.stale.set(false); this.error.set(''); this.success.set(''); this.reviewed = false; this.reason = '';
      const id = Number(params.get('id')); this.id = Number.isSafeInteger(id) && id > 0 ? id : null; this.form = this.blank();
      if (!this.id) { this.error.set('Invalid meeting. Open minutes from meeting details.'); return; } this.load();
    });
  }
  refresh(): void { if (!this.busy() && !this.editing() && !this.confirmation() && this.id) { this.success.set(''); this.load(); } }
  private clearHistory(): void {
    this.historyRequest?.unsubscribe(); this.revisionRequest?.unsubscribe(); this.historyOpen.set(false); this.history.set([]); this.nextBeforeId.set(null); this.historyError.set(''); this.revision.set(null); this.historyLoading.set(false); this.revisionLoading.set(false);
  }
  // Reloads keep the current content on screen (no blank page, no jump to the top); a failed reload clears it.
  private load(): void {
    this.loadRequest?.unsubscribe(); this.clearHistory(); this.loading.set(true); this.error.set(''); this.stale.set(false);
    this.loadRequest = this.service.get(this.id!).pipe(map(r => { if (!r.success || !r.data) throw new Error(r.message || 'Unable to load minutes.'); return r.data; }),
      takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false))).subscribe({ next: p => this.page.set(p), error: e => { this.page.set(null); this.error.set(
        [401,403,404].includes(e.status) ? 'This meeting is unavailable or your access has changed.' : e.error?.message || e.message || 'Unable to load minutes. Refresh to retry.'); } });
  }
  private available(): boolean { return !!this.page() && !this.busy() && !this.stale() && !this.editing() && !this.confirmation(); }
  open(): void {
    if (!this.available() || !this.page()?.canEdit) return;
    const m = this.page()?.minutes; this.form = m ? this.input(m) : this.blank(); this.editing.set(true); this.error.set(''); this.success.set('');
  }
  close(): void { if (this.busy()) return; this.editing.set(false); this.confirmation.set(null); this.form = this.blank(); this.reason = ''; this.reviewed = false; }
  private input(m: MinutesInput): MinutesInput {
    return { meetingOccurrenceId: this.id!, summary: m.summary?.trim() || null, discussion: m.discussion?.trim() || null, decision: m.decision?.trim() || null, conclusion: m.conclusion?.trim() || null };
  }
  save(): void {
    if (!this.editing() || !this.page()?.canEdit || this.busy() || this.stale()) return;
    const body = this.input(this.form); const texts = this.fields.map(f => body[f.key]);
    if (!texts.some(Boolean) || texts.some(t => (t?.length ?? 0) > 20000)) { this.error.set('Enter some minutes. Each section can contain up to 20,000 characters.'); return; }
    const item = this.page()?.minutes; this.change(item ? this.service.update(item, body) : this.service.create(body));
  }
  ask(action: 'finalize' | 'reopen'): void {
    if (!this.available() || !this.page()?.minutes || !(action === 'finalize' ? this.page()?.canFinalize : this.page()?.canReopen)) return;
    this.confirmation.set(action); this.reviewed = false; this.reason = ''; this.error.set(''); this.success.set('');
  }
  confirm(): void {
    const p = this.page(), action = this.confirmation(); if (!p?.minutes || !action || this.busy() || this.stale()) return;
    if (action === 'finalize') { if (!p.canFinalize || !this.reviewed) return; this.change(this.service.finalize(p.minutes)); }
    else { if (!p.canReopen || !this.reason.trim() || this.reason.trim().length > 500) { this.error.set('Enter a reopening reason of 1–500 characters.'); return; } this.change(this.service.reopen(p.minutes, this.reason.trim())); }
  }
  private change(request: Observable<ApiResponse<MinutesRecord>>): void {
    const context = this.context; this.saving.set(true); this.error.set(''); this.success.set('');
    this.writeRequest = request.pipe(takeUntilDestroyed(this.destroy), finalize(() => { if (context === this.context) this.saving.set(false); })).subscribe({
      next: r => {
        if (context !== this.context) return; if (!r.success) { this.error.set(r.message || 'Unable to save minutes.'); return; }
        this.editing.set(false); this.confirmation.set(null); this.form = this.blank(); this.reason = ''; this.reviewed = false; this.success.set(r.message || 'Minutes saved.'); this.load();
      }, error: e => {
        if (context !== this.context) return;
        if ([401,403,404].includes(e.status)) { this.page.set(null); this.clearHistory(); this.editing.set(false); this.confirmation.set(null); this.form = this.blank(); }
        if (e.status === 409) this.stale.set(true);
        this.error.set(e.error?.message || 'Unable to save minutes. Your entries are still here; please retry.');
      }
    });
  }
  loadHistory(older = false): void {
    if (!this.page()?.canManage || this.historyLoading() || this.busy() || older && !this.nextBeforeId()) return;
    this.historyOpen.set(true); this.historyLoading.set(true); this.historyError.set('');
    this.historyRequest = this.service.history(this.id!, older ? this.nextBeforeId() : null).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.historyLoading.set(false))).subscribe({
      next: r => { if (!r.success || !r.data) { this.history.set([]); this.revision.set(null); this.nextBeforeId.set(null); this.historyError.set(r.message || 'Unable to load history.'); return; }
        this.history.update(rows => older ? [...rows, ...r.data!.items.filter(x => !rows.some(y => y.auditId === x.auditId))] : r.data!.items); this.nextBeforeId.set(r.data.nextBeforeId); },
      error: e => this.historyFailure(e)
    });
  }
  openRevision(entry: MinutesHistoryEntry): void {
    if (!this.page()?.canManage || this.revisionLoading() || this.busy()) return;
    this.revision.set(null); this.revisionLoading.set(true); this.historyError.set('');
    this.revisionRequest = this.service.revision(entry.auditId).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.revisionLoading.set(false))).subscribe({
      next: r => { if (!r.success || !r.data) { this.historyError.set(r.message || 'Unable to load this revision.'); return; } this.revision.set(r.data); }, error: e => this.historyFailure(e)
    });
  }
  private historyFailure(e: { status?: number; error?: { message?: string } }): void {
    this.history.set([]); this.revision.set(null); this.nextBeforeId.set(null);
    if ([401,403,404].includes(e.status ?? 0)) { this.page.set(null); this.clearHistory(); this.writeRequest?.unsubscribe(); this.editing.set(false); this.confirmation.set(null); this.form = this.blank(); this.reason = ''; this.reviewed = false; this.error.set('Minutes access has changed. Refresh the meeting.'); }
    this.historyError.set(e.error?.message || 'Unable to load revision history. Please retry.');
  }
  clock(value: string | null): string { return localClock(value); }
  eventLabel(action: string): string { return ({ MinutesDraftCreated: 'Draft created', MinutesDraftUpdated: 'Draft updated', MinutesFinalized: 'Approved and finalized', MinutesReopened: 'Reopened for revision' } as Record<string,string>)[action] ?? action; }
}
