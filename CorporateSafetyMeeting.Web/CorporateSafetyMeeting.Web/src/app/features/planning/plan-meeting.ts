import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, forkJoin } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { MeetingTypeService } from '../../core/services/meeting-type.service';
import { MeetingModeService } from '../../core/services/meeting-mode.service';
import { MeetingLookupService } from '../../core/services/meeting-lookup.service';
import { FacilityChoices, FacilityOptionsService } from '../../core/services/facility-options.service';
import { PlanMeetingInput, PlanMeetingResult, PlannerService } from '../../core/services/planner.service';
import { MeetingType } from '../../core/models/meeting-type.model';
import { MeetingMode } from '../../core/models/meeting-mode.model';
import { EmployeeLookup, RecurrenceFrequency } from '../../core/models/meeting-recurrence.model';
import { DEFAULT_TIME_ZONE, timeZoneChoices, timeZoneLabel } from '../../core/time-zones';

type EndType = 'Occurrences' | 'Date' | 'Never';
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const UNITS: Record<string, string> = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', QUARTERLY: 'quarter', YEARLY: 'year' };
const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const seconds = (t: string) => (t.length === 5 ? t + ':00' : t);

function emptyForm(hostId: number | null) {
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  return {
    title: '', meetingTypeId: null as number | null, meetingModeId: null as number | null, facilityId: null as number | null,
    description: '', meetingCodePrefix: '', date: isoDate(tomorrow), startTime: '10:00', endTime: '11:00',
    timeZone: DEFAULT_TIME_ZONE, physicalLocation: '', hostEmployeeId: hostId,
    frequencyId: null as number | null, interval: 1, days: [] as string[], endType: 'Occurrences' as EndType, count: 10, endDate: '',
  };
}

// One page instead of five: series, schedule, repeat rule, meetings and people are created together.
@Component({ selector: 'app-plan-meeting', standalone: false, templateUrl: './plan-meeting.html', styleUrl: './plan-meeting.css' })
export class PlanMeetingPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly planner = inject(PlannerService);
  private readonly typesApi = inject(MeetingTypeService);
  private readonly modesApi = inject(MeetingModeService);
  private readonly lookups = inject(MeetingLookupService);
  private readonly facilityApi = inject(FacilityOptionsService);

  readonly weekdays = WEEKDAYS;
  readonly months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  readonly types = signal<MeetingType[]>([]);
  readonly modes = signal<MeetingMode[]>([]);
  readonly people = signal<EmployeeLookup[]>([]);
  readonly frequencies = signal<RecurrenceFrequency[]>([]);
  readonly facilityChoices = signal<FacilityChoices | null>(null);
  readonly facilities = computed(() => this.facilityChoices()?.facilities ?? []);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly loadError = signal('');
  readonly error = signal('');
  readonly result = signal<PlanMeetingResult | null>(null);
  readonly resultMessage = signal('');
  readonly participants = signal<number[]>([]);
  readonly today = isoDate(new Date());
  readonly zones = timeZoneChoices().map(zone => ({ zone, label: timeZoneLabel(zone) }));
  form = emptyForm(this.auth.user()?.employeeId ?? null);

  // Host is shown in the picker as already included.
  readonly hostNote = signal(new Map<number, string>());

  ngOnInit(): void { this.load(); }

  load(): void {
    this.busy.set(true); this.loadError.set('');
    forkJoin({
      types: this.typesApi.getAll(), modes: this.modesApi.getAll(), people: this.lookups.getEmployees(),
      frequencies: this.lookups.getRecurrenceFrequencies(), facilities: this.facilityApi.get(),
    }).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
      next: r => {
        if (!r.types.success || !r.modes.success || !r.people.success || !r.frequencies.success || !r.facilities.success) {
          this.loadError.set('Unable to load the meeting choices. Use Retry.'); return;
        }
        this.types.set((r.types.data ?? []).filter(t => t.isDeleted !== 'Y'));
        this.modes.set((r.modes.data ?? []).filter(m => m.isDeleted !== 'Y'));
        this.people.set(r.people.data ?? []); this.frequencies.set(r.frequencies.data ?? []);
        this.facilityChoices.set(r.facilities.data);
        if (!this.people().some(p => p.employeeId === this.form.hostEmployeeId)) this.form.hostEmployeeId = null;
        const online = this.modes().find(m => m.meetingModeName.toLowerCase() === 'online');
        if (!this.form.meetingModeId) this.form.meetingModeId = online?.meetingModeId ?? null;
        this.hostChanged(); this.ready.set(true);
      },
      error: e => this.loadError.set(this.message(e, 'Unable to load the meeting choices. Use Retry.')),
    });
  }

  // ---- Derived form state ----
  modeName(): string { return this.modes().find(m => m.meetingModeId === this.form.meetingModeId)?.meetingModeName.trim().toLowerCase() ?? ''; }
  needsLocation(): boolean { return this.modeName() === 'physical' || this.modeName() === 'hybrid'; }
  repeatAllowed(): boolean { return this.types().find(t => t.meetingTypeId === this.form.meetingTypeId)?.isRecurringAllowed === 'Y'; }
  frequency(): string { return this.frequencies().find(f => f.recurrenceFrequencyId === this.form.frequencyId)?.frequencyName.trim().toUpperCase() ?? ''; }
  unit(): string { return UNITS[this.frequency()] ?? 'period'; }
  activeFacilities() { return this.facilities().filter(f => f.active); }
  dateWeekday(): string { return this.form.date ? WEEKDAYS[(new Date(this.form.date + 'T00:00:00').getDay() + 6) % 7] : ''; }

  typeChanged(): void { if (!this.repeatAllowed()) this.form.frequencyId = null; }
  frequencyChanged(): void {
    if (this.frequency() === 'WEEKLY' && !this.form.days.length && this.dateWeekday()) this.form.days = [this.dateWeekday()];
  }
  toggleDay(day: string, on: boolean): void {
    this.form.days = WEEKDAYS.filter(d => d === day ? on : this.form.days.includes(d));
  }
  hostChanged(): void {
    const host = this.form.hostEmployeeId;
    this.hostNote.set(host ? new Map([[host, 'Host']]) : new Map());
    if (host) this.participants.update(list => list.filter(id => id !== host));
  }

  // A plain-language summary of the repeat rule, e.g. "Every 2 weeks on Monday and Thursday, 10 meetings".
  repeatSummary(): string {
    if (!this.form.frequencyId) return `One meeting on ${this.niceDate(this.form.date)}.`;
    const n = Math.max(1, Number(this.form.interval) || 1);
    let text = n === 1 ? `Every ${this.unit()}` : `Every ${n} ${this.unit()}s`;
    if (this.frequency() === 'WEEKLY' && this.form.days.length) text += ' on ' + this.joinWords(this.form.days);
    text += `, starting ${this.niceDate(this.form.date)}`;
    if (this.form.endType === 'Occurrences') text += `, ${this.form.count || 0} meeting${this.form.count === 1 ? '' : 's'} in total.`;
    else if (this.form.endType === 'Date') text += this.form.endDate ? `, until ${this.niceDate(this.form.endDate)}.` : '.';
    else text += '. No end date: meetings are kept 12 months ahead and topped up automatically.';
    return text;
  }

  // ---- Submit ----
  submit(): void {
    if (this.busy() || !this.ready()) return;
    const f = this.form;
    const problem = !f.title.trim() ? 'Enter a meeting title.'
      : !f.meetingTypeId ? 'Choose a meeting type.'
      : !f.meetingModeId ? 'Choose how people will meet.'
      : !f.date || !f.startTime || !f.endTime ? 'Enter the date, start time and end time.'
      : f.date < this.today ? 'Choose a first meeting date from today onwards.'
      : f.endTime <= f.startTime ? 'The end time must be later than the start time.'
      : this.needsLocation() && !f.physicalLocation.trim() ? 'Enter the location for an in-person or hybrid meeting.'
      : !f.hostEmployeeId ? 'Choose a host.'
      : f.frequencyId && this.frequency() === 'WEEKLY' && !f.days.length ? 'Choose at least one weekday.'
      : f.frequencyId && f.endType === 'Occurrences' && !(f.count >= 1 && f.count <= 1000) ? 'Enter how many meetings to create (1 to 1,000).'
      : f.frequencyId && f.endType === 'Date' && (!f.endDate || f.endDate < f.date) ? 'Choose an end date on or after the first meeting.'
      : '';
    this.error.set(problem);
    if (problem) { this.focusError(); return; }
    const body: PlanMeetingInput = {
      title: f.title.trim(), meetingCodePrefix: f.meetingCodePrefix.trim() || null, meetingTypeId: f.meetingTypeId!, meetingModeId: f.meetingModeId!,
      facilityId: f.facilityId, facilityVersion: f.facilityId ? this.facilityChoices()?.structureVersion ?? null : null,
      description: f.description.trim() || null, date: f.date, startTime: seconds(f.startTime), endTime: seconds(f.endTime),
      timeZone: f.timeZone, physicalLocation: this.modeName() === 'online' ? null : f.physicalLocation.trim() || null,
      hostEmployeeId: f.hostEmployeeId!, participantIds: this.participants(),
      repeat: !f.frequencyId ? null : {
        recurrenceFrequencyId: f.frequencyId, repeatInterval: Math.max(1, Number(f.interval) || 1),
        daysOfWeek: this.frequency() === 'WEEKLY' ? f.days.join(',') : null,
        dayOfMonth: null, monthOfYear: null, // Monthly and yearly meetings repeat on the first meeting's day and month.
        recurrenceEndType: f.endType, endDate: f.endType === 'Date' ? f.endDate : null, totalOccurrences: f.endType === 'Occurrences' ? Number(f.count) : null,
      },
    };
    this.busy.set(true);
    this.planner.plan(body).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
      next: r => {
        if (!r.success || !r.data) { this.error.set(r.message || 'Unable to create the meeting.'); this.focusError(); return; }
        this.result.set(r.data); this.resultMessage.set(r.message);
        setTimeout(() => document.getElementById('plan-result')?.focus());
      },
      error: e => { this.error.set(this.message(e, 'Unable to create the meeting. Your entries are still here; please retry.')); this.focusError(); },
    });
  }

  planAnother(): void {
    this.form = emptyForm(this.auth.user()?.employeeId ?? null);
    const online = this.modes().find(m => m.meetingModeName.toLowerCase() === 'online');
    this.form.meetingModeId = online?.meetingModeId ?? null;
    this.participants.set([]); this.hostChanged();
    this.result.set(null); this.error.set('');
    setTimeout(() => document.getElementById('plan-title')?.focus());
  }

  niceDate(value: string): string {
    if (!value) return '';
    return new Date(value.slice(0, 10) + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  niceTime(value: string): string { return value.slice(11, 16); }
  private joinWords(words: string[]): string { return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`; }
  private focusError(): void { setTimeout(() => document.getElementById('plan-error')?.focus()); }
  private message(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 0) return 'Unable to reach the server. Check your connection and retry.';
    const body = error.error;
    const raw = !body?.errors ? [] : Array.isArray(body.errors) ? body.errors : typeof body.errors === 'object' ? Object.values(body.errors).flat() : [];
    const details = raw.filter((x: unknown) => typeof x === 'string');
    return details.join(' ') || body?.message || fallback;
  }
}
