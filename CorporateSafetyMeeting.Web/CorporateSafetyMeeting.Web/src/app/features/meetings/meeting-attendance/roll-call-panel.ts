import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, finalize } from 'rxjs';
import { ApiResponse } from '../../../core/models/api-response.model';
import { MeetingAttendanceService } from '../../../core/services/meeting-attendance.service';
import { AttendanceReview, AttendanceReviewPerson } from '../../../core/models/attendance-review.model';

type Mark = 'Present' | 'Late' | 'Absent' | 'Excused';
const MARKS: Mark[] = ['Present', 'Late', 'Absent', 'Excused'];

// Attendance for everyone at once, for in-person meetings where nobody joins the online room.
// "live": during the meeting, the host or organizer takes a roll call. "review": after it ends, the organizer
// saves reviewed outcomes for many people with one reason (each is still checked like a single review).
@Component({
  selector: 'app-roll-call-panel',
  standalone: true,
  template: `
    <section class="panel roll" aria-labelledby="roll-title">
      <div class="head">
        <div>
          <h2 id="roll-title">{{ mode() === 'live' ? 'Take attendance' : 'Review attendance for everyone' }}</h2>
          <p>{{ mode() === 'live'
            ? 'Tick who is in the room. Present and late times run until the meeting ends. People who joined online are recorded automatically.'
            : 'Record what happened for many people at once, for example from a signed attendance sheet. One reason is saved for everyone you mark.' }}</p>
        </div>
        @if (!open()) { <button type="button" class="btn btn-primary" (click)="start()">{{ mode() === 'live' ? 'Take attendance' : 'Review everyone' }}</button> }
      </div>
      @if (open()) {
        <div class="tools">
          <button type="button" class="btn btn-secondary" (click)="markAll('Present')">Everyone present</button>
          <button type="button" class="btn btn-secondary" (click)="markAll(null)">Clear</button>
          <span class="count" role="status">{{ marked().length }} of {{ choosable().length }} marked</span>
        </div>
        <ul class="people">
          @for (p of people(); track p.employeeId) {
            <li>
              <span class="who"><strong>{{ p.employeeName }}</strong><small>{{ p.employeeCode }}{{ p.roleName ? ' · ' + p.roleName : '' }}</small></span>
              @if (online(p)) { <em>Joined online</em> } @else {
                <span class="marks" role="radiogroup" [attr.aria-label]="'Attendance for ' + p.employeeName">
                  @for (m of options; track m) {
                    <label [class.on]="marks()[p.employeeId] === m"><input type="radio" [name]="'roll-' + p.employeeId" [checked]="marks()[p.employeeId] === m" (change)="mark(p.employeeId, m)"> {{ m }}</label>
                  }
                </span>
              }
            </li>
          } @empty { <li class="none">Nobody is assigned to this meeting.</li> }
        </ul>
        @if (mode() === 'review') {
          <div class="review">
            <label for="roll-reason">Reason and evidence <span aria-hidden="true">*</span></label>
            <textarea id="roll-reason" rows="2" maxlength="500" [value]="reason()" (input)="reason.set($any($event.target).value)"></textarea>
            <label class="check"><input type="checkbox" [checked]="wholeMeeting()" (change)="wholeMeeting.set($any($event.target).checked)"> People marked present attended the whole meeting ({{ review().maxDurationMinutes || 0 }} min)</label>
            <label class="check"><input type="checkbox" [checked]="confirmed()" (change)="confirmed.set($any($event.target).checked)"> I checked the evidence and confirm these attendance outcomes.</label>
          </div>
        }
        @if (error()) { <p class="alert alert-error" role="alert">{{ error() }}</p> }
        <div class="actions">
          <button type="button" class="btn btn-secondary" (click)="open.set(false)" [disabled]="saving()">Cancel</button>
          <button type="button" class="btn btn-primary" (click)="save()" [disabled]="saving() || !marked().length">{{ saving() ? 'Saving…' : 'Save ' + marked().length + (marked().length === 1 ? ' person' : ' people') }}</button>
        </div>
      }
    </section>`,
  styles: `
    .roll{border-top:3px solid #16857f;margin:20px 0}
    .head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.head h2{margin:0 0 4px}.head p{margin:0;color:#617581;font-size:.9rem;max-width:60ch}
    .tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:16px 0 10px}.tools .btn{min-height:36px;padding:6px 12px}
    .count{margin-left:auto;font-size:.8125rem;font-weight:600;color:#216640;background:#e5f3eb;padding:3px 10px;border-radius:999px}
    .people{list-style:none;margin:0;padding:0;border:1px solid #dce3e8;border-radius:10px}
    .people li{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid #edf1f4}.people li:last-child{border:0}
    .who{display:flex;flex-direction:column;min-width:160px}.who small{color:#617581}
    .marks{display:flex;gap:6px;flex-wrap:wrap}
    .marks label{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border:1px solid #d6e0e5;border-radius:8px;font-weight:500;cursor:pointer;background:#fff}
    .marks label.on{border-color:#16857f;background:#e9f6f3}
    em{font-style:normal;font-size:.8125rem;font-weight:600;color:#3e59a3;background:#edf1fc;padding:4px 10px;border-radius:6px}
    .none{color:#617581}
    .review{display:flex;flex-direction:column;gap:8px;margin-top:16px}.check{display:flex;gap:8px;align-items:flex-start;font-weight:400}
    .actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}`,
})
export class RollCallPanel {
  private readonly api = inject(MeetingAttendanceService);
  private readonly destroy = inject(DestroyRef);
  readonly review = input.required<AttendanceReview>();
  readonly mode = input.required<'live' | 'review'>();
  readonly saved = output<string>();

  readonly options = MARKS;
  readonly open = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly marks = signal<Record<number, Mark | undefined>>({});
  readonly reason = signal('Roll call taken in the room.');
  readonly wholeMeeting = signal(true);
  readonly confirmed = signal(false);

  readonly people = computed(() => this.review().people.filter(p => p.assignment === 'Assigned' && p.employeeActive));
  readonly choosable = computed(() => this.people().filter(p => !this.online(p)));
  readonly marked = computed(() => this.choosable().filter(p => this.marks()[p.employeeId]));

  online(p: AttendanceReviewPerson): boolean { return this.mode() === 'live' && p.records.some(r => r.source === 'Room'); }

  // Starts from what is already known: the reviewed outcome, or the recorded status.
  start(): void {
    const marks: Record<number, Mark | undefined> = {};
    for (const p of this.choosable()) {
      const known = (this.mode() === 'review' && p.correction?.state === 'Approved' ? p.correction.statusName : p.records.at(-1)?.statusName) as Mark | undefined;
      marks[p.employeeId] = known && MARKS.includes(known) ? known : undefined;
    }
    this.marks.set(marks); this.error.set(''); this.confirmed.set(false); this.open.set(true);
  }
  mark(id: number, value: Mark): void { this.marks.update(m => ({ ...m, [id]: value })); }
  markAll(value: Mark | null): void {
    this.marks.set(Object.fromEntries(this.choosable().map(p => [p.employeeId, value ?? undefined])));
  }

  save(): void {
    if (this.saving() || !this.marked().length) return;
    const meeting = this.review().meetingOccurrenceId;
    let request: Observable<ApiResponse<unknown>>;
    if (this.mode() === 'live') {
      request = this.api.rollCall(meeting, this.marked().map(p => ({ employeeId: p.employeeId, status: this.marks()[p.employeeId]! })));
    } else {
      const reason = this.reason().trim();
      if (!reason || !this.confirmed()) { this.error.set('Enter the reason and evidence, and confirm the outcomes.'); return; }
      const statuses = new Map((this.review().correctionStatuses ?? []).map(s => [s.statusName, s.attendanceStatusId]));
      const missing = this.marked().find(p => !statuses.has(this.marks()[p.employeeId]!) || !p.sourceToken);
      if (missing) { this.error.set(`${missing.employeeName} cannot be reviewed right now. Refresh attendance and try again.`); return; }
      request = this.api.reviewMany(meeting, {
        reason, confirmed: true, entries: this.marked().map(p => {
          const mark = this.marks()[p.employeeId]!;
          return { employeeId: p.employeeId, version: p.correction?.version ?? null, sourceToken: p.sourceToken!, attendanceStatusId: statuses.get(mark)!,
            durationMinutes: mark === 'Present' && this.wholeMeeting() ? this.review().maxDurationMinutes ?? null : null };
        }),
      });
    }
    this.saving.set(true); this.error.set('');
    request.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.saving.set(false))).subscribe({
      next: r => { if (!r.success) { this.error.set(r.message || 'Unable to save attendance.'); return; } this.open.set(false); this.saved.emit(r.message); },
      error: (e: unknown) => this.error.set(e instanceof HttpErrorResponse && (e.error?.message || e.status === 0)
        ? e.status === 0 ? 'Unable to reach the server. Your marks are still here; please retry.' : e.error.message
        : 'Unable to save attendance. Your marks are still here; please retry.'),
    });
  }
}
