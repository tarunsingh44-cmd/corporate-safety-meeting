import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, finalize, forkJoin, map } from 'rxjs';
import { ApiResponse } from '../../../core/models/api-response.model';
import { MeetingSeries } from '../../../core/models/meeting-series.model';
import { MeetingSchedule } from '../../../core/models/meeting-schedule.model';
import { MeetingType } from '../../../core/models/meeting-type.model';
import { MeetingOccurrence } from '../../../core/models/meeting-occurrence.model';
import { CreateMeetingRecurrence, EmployeeLookup, MeetingRecurrence, RecurrenceEndType, RecurrenceFrequency } from '../../../core/models/meeting-recurrence.model';
import { MeetingSeriesService } from '../../../core/services/meeting-series.service';
import { MeetingScheduleService } from '../../../core/services/meeting-schedule.service';
import { MeetingTypeService } from '../../../core/services/meeting-type.service';
import { MeetingOccurrenceService } from '../../../core/services/meeting-occurrence.service';
import { MeetingRecurrenceService } from '../../../core/services/meeting-recurrence.service';
import { MeetingLookupService } from '../../../core/services/meeting-lookup.service';
import { AuthService } from '../../../core/services/auth.service';
import { apiErrorMessage } from '../../../core/api-error';

interface RecurrenceForm {
  recurrenceFrequencyId: number | null;
  repeatInterval: number | null;
  days: string[];
  dayOfMonth: number | null;
  monthOfYear: number | null;
  recurrenceEndType: string;
  endDate: string;
  totalOccurrences: number | null;
}

@Component({
  selector: 'app-meeting-recurrence', standalone: false,
  templateUrl: './meeting-recurrence.html', styleUrl: './meeting-recurrence.css'
})
export class MeetingRecurrencePage implements OnInit {
  readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly seriesService = inject(MeetingSeriesService);
  private readonly scheduleService = inject(MeetingScheduleService);
  private readonly typeService = inject(MeetingTypeService);
  private readonly occurrenceService = inject(MeetingOccurrenceService);
  private readonly recurrenceService = inject(MeetingRecurrenceService);
  private readonly lookupService = inject(MeetingLookupService);

  readonly series = signal<MeetingSeries[]>([]);
  readonly schedules = signal<MeetingSchedule[]>([]);
  readonly types = signal<MeetingType[]>([]);
  readonly recurrences = signal<MeetingRecurrence[]>([]);
  readonly occurrences = signal<MeetingOccurrence[]>([]);
  readonly frequencies = signal<RecurrenceFrequency[]>([]);
  readonly employees = signal<EmployeeLookup[]>([]);
  readonly seriesId = signal<number | null>(null);
  readonly scheduleId = signal<number | null>(null);
  readonly selectedSeries = computed(() => this.series().find(item => item.meetingSeriesId === this.seriesId()));
  readonly seriesSchedules = computed(() => this.schedules().filter(item => item.meetingSeriesId === this.seriesId()));
  readonly selectedSchedule = computed(() => this.seriesSchedules().find(item => item.meetingScheduleId === this.scheduleId()));
  readonly seriesRecurrences = computed(() => this.recurrences().filter(item => item.meetingSeriesId === this.seriesId()));
  readonly seriesOccurrences = computed(() => this.occurrences().filter(item => item.meetingSeriesId === this.seriesId())
    .sort((a, b) => a.scheduledStartDateTime.localeCompare(b.scheduledStartDateTime) || a.meetingOccurrenceId - b.meetingOccurrenceId));
  readonly recurrenceAllowed = computed(() => this.selectedSeries()?.isRecurring === 'Y' && this.types().some(
    type => type.meetingTypeId === this.selectedSeries()?.meetingTypeId && type.isRecurringAllowed === 'Y'));
  readonly loading = signal(false);
  readonly ready = signal(false);
  readonly action = signal<'saving' | 'removing' | 'generating' | null>(null);
  readonly busy = computed(() => this.loading() || this.action() !== null);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly formError = signal('');
  readonly successMessage = signal('');
  readonly editing = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  readonly months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  createdBy: number | null = this.auth.user()?.employeeId ?? null;
  form: RecurrenceForm = this.emptyForm();

  ngOnInit(): void { this.load(); }

  refresh(): void {
    if (this.busy() || this.editing()) return;
    this.actionError.set('');
    this.load();
  }

  private load(): void {
    // The page stays on screen while it reloads after a change; only a failed load hides it.
    this.loading.set(true);
    this.loadError.set('');
    forkJoin({
      series: this.seriesService.getAll(), schedules: this.scheduleService.getAll(),
      types: this.typeService.getAll(), recurrences: this.recurrenceService.getAll(),
      occurrences: this.occurrenceService.getAll(), frequencies: this.lookupService.getRecurrenceFrequencies(),
      employees: this.lookupService.getEmployees()
    }).pipe(
      map(result => {
        for (const response of Object.values(result)) {
          if (!response.success || !Array.isArray(response.data)) {
            throw new Error(response.message || 'Unable to load meeting planning data.');
          }
        }
        return result;
      }), takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))
    ).subscribe({
      next: result => {
        this.series.set(result.series.data.filter(item => item.isActive === 'Y'));
        this.schedules.set(result.schedules.data!.filter(item => item.isActive === 'Y'));
        this.types.set(result.types.data.filter(item => item.isDeleted === 'N'));
        this.recurrences.set(result.recurrences.data!);
        this.occurrences.set(result.occurrences.data);
        this.frequencies.set(result.frequencies.data!);
        this.employees.set(result.employees.data!);
        if (this.seriesId() !== null && !this.selectedSeries()) {
          this.seriesId.set(null);
          this.actionError.set('The selected series is no longer active. Select another series.');
        }
        this.selectDefaultSchedule();
        if (!this.employees().some(item => item.employeeId === this.createdBy)) this.createdBy = null;
        this.ready.set(true);
      },
      error: error => { this.ready.set(false); this.loadError.set(apiErrorMessage(error, 'Unable to load meeting planning data. Use Refresh to retry.')); }
    });
  }

  selectSeries(id: number | null): void {
    if (this.busy() || this.editing() || !this.ready()) return;
    this.seriesId.set(id);
    this.scheduleId.set(null);
    this.selectDefaultSchedule();
    this.actionError.set('');
    this.successMessage.set('');
  }

  private selectDefaultSchedule(): void {
    if (!this.selectedSchedule()) {
      this.scheduleId.set(this.seriesSchedules().length === 1 ? this.seriesSchedules()[0].meetingScheduleId : null);
    }
  }

  openEditor(item?: MeetingRecurrence): void {
    if (this.busy() || !this.ready() || !this.recurrenceAllowed() || this.editing()) return;
    if (item && item.meetingSeriesId !== this.seriesId()) return;
    if (!item && this.seriesRecurrences().length) return;
    this.editingId.set(item?.meetingRecurrenceId ?? null);
    this.form = item ? {
      recurrenceFrequencyId: item.recurrenceFrequencyId, repeatInterval: item.repeatInterval,
      days: this.weekdays.filter(day => (item.daysOfWeek ?? '').split(',').some(value => value.trim().toLowerCase() === day.toLowerCase())),
      dayOfMonth: item.dayOfMonth, monthOfYear: item.monthOfYear,
      recurrenceEndType: item.recurrenceEndType ?? '', endDate: item.endDate ?? '', totalOccurrences: item.totalOccurrences
    } : this.emptyForm();
    this.formError.set('');
    this.actionError.set('');
    this.successMessage.set('');
    this.editing.set(true);
  }

  cancelEditor(): void {
    if (this.busy()) return;
    this.editing.set(false);
    this.editingId.set(null);
    this.formError.set('');
  }

  frequency(): string {
    return this.frequencies().find(item => item.recurrenceFrequencyId === this.form.recurrenceFrequencyId)?.frequencyName.trim().toUpperCase() ?? '';
  }

  changeFrequency(): void {
    this.form.days = [];
    this.form.dayOfMonth = null;
    this.form.monthOfYear = null;
  }

  toggleDay(day: string, checked: boolean): void {
    this.form.days = this.weekdays.filter(value => value === day ? checked : this.form.days.includes(value));
  }

  changeEndType(): void {
    this.form.endDate = '';
    this.form.totalOccurrences = this.form.recurrenceEndType === 'Occurrences' ? 10 : null;
  }

  save(): void {
    if (this.busy() || !this.ready() || !this.editing()) return;
    const error = this.validateForm();
    this.formError.set(error);
    if (error) return;
    const frequency = this.frequency();
    const request: CreateMeetingRecurrence = {
      meetingSeriesId: this.seriesId()!, recurrenceFrequencyId: this.form.recurrenceFrequencyId!,
      repeatInterval: this.form.repeatInterval!, daysOfWeek: frequency === 'WEEKLY' ? this.form.days.join(',') : null,
      dayOfMonth: ['MONTHLY', 'QUARTERLY', 'YEARLY'].includes(frequency) ? this.form.dayOfMonth : null,
      monthOfYear: frequency === 'YEARLY' ? this.form.monthOfYear : null,
      recurrenceEndType: this.form.recurrenceEndType as RecurrenceEndType,
      endDate: this.form.recurrenceEndType === 'Date' ? this.form.endDate : null,
      totalOccurrences: this.form.recurrenceEndType === 'Occurrences' ? this.form.totalOccurrences : null
    };
    const operation: Observable<ApiResponse<MeetingRecurrence | null>> = this.editingId() === null
      ? this.recurrenceService.create(request) : this.recurrenceService.update(this.editingId()!, request);
    this.action.set('saving');
    operation.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.action.set(null))).subscribe({
      next: response => {
        if (!response.success) { this.formError.set(response.message || 'Unable to save recurrence.'); return; }
        this.editing.set(false);
        this.editingId.set(null);
        this.successMessage.set('Recurrence saved. Generate occurrences when you are ready. Existing meetings keep their dates and times.');
        this.load();
      }, error: error => this.formError.set(apiErrorMessage(error, 'Unable to save recurrence.'))
    });
  }

  remove(item: MeetingRecurrence): void {
    if (this.busy() || this.editing() || !this.ready() || item.meetingSeriesId !== this.seriesId()) return;
    if (!window.confirm('Remove this recurrence configuration? Existing meeting occurrences will be kept.')) return;
    this.actionError.set('');
    this.successMessage.set('');
    this.action.set('removing');
    this.recurrenceService.delete(item.meetingRecurrenceId).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.action.set(null))
    ).subscribe({
      next: response => {
        if (!response.success) { this.actionError.set(response.message || 'Unable to remove recurrence.'); return; }
        this.successMessage.set('Recurrence removed. Existing meeting occurrences have been kept.');
        this.load();
      }, error: error => this.actionError.set(apiErrorMessage(error, 'Unable to remove recurrence.'))
    });
  }

  generationBlock(): string {
    if (!this.ready() || !this.selectedSeries()) return 'Select an active meeting series.';
    if (this.editing()) return 'Save or cancel the recurrence editor before generating occurrences.';
    if (!this.selectedSchedule()) return 'Select an active schedule for this series.';
    if (this.selectedSeries()?.isRecurring === 'Y') {
      if (!this.recurrenceAllowed()) return 'This meeting type does not allow recurrence. Update the meeting series first.';
      if (this.seriesRecurrences().length !== 1) return 'Save exactly one recurrence configuration before generating.';
    }
    if (!this.employees().some(item => item.employeeId === this.createdBy)) return 'Select the employee recording these occurrences.';
    return '';
  }

  generate(): void {
    if (this.busy() || !this.ready()) return;
    const error = this.generationBlock();
    this.actionError.set(error);
    if (error) return;
    this.successMessage.set('');
    this.action.set('generating');
    this.occurrenceService.generate(this.seriesId()!, this.scheduleId()!, this.createdBy!).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.action.set(null))
    ).subscribe({
      next: response => {
        if (!response.success) { this.actionError.set(response.message || 'Unable to generate occurrences.'); return; }
        const count = response.data;
        this.successMessage.set(typeof count === 'number' && Number.isInteger(count) && count >= 0
          ? count === 0 ? 'No new occurrences. All intended dates already exist or no dates match this period.'
            : `${count} new occurrence${count === 1 ? '' : 's'} generated. Existing meetings have been kept.`
          : 'Generation completed. Refreshing occurrences to verify the result.');
        this.load();
      }, error: error => this.actionError.set(apiErrorMessage(error, 'Unable to generate occurrences.'))
    });
  }

  describe(item: MeetingRecurrence): string {
    const parts = [`${item.frequencyName || 'Unavailable frequency'} · every ${item.repeatInterval} interval(s)`];
    if (item.daysOfWeek) parts.push(item.daysOfWeek.replaceAll(',', ', '));
    if (item.dayOfMonth) parts.push(`day ${item.dayOfMonth}`);
    if (item.monthOfYear) parts.push(this.months[item.monthOfYear - 1] ?? 'Invalid month');
    parts.push(item.recurrenceEndType === 'Date' ? `through ${item.endDate}`
      : item.recurrenceEndType === 'Occurrences' ? `${item.totalOccurrences} intended dates`
        : item.recurrenceEndType === 'Never' ? 'one year from schedule start' : 'End condition needs correction');
    return parts.join(' · ');
  }

  private validateForm(): string {
    if (!this.recurrenceAllowed()) return 'Select a series whose meeting type allows recurrence.';
    if (!this.frequency()) return 'Select an available recurrence frequency.';
    if (!this.integerBetween(this.form.repeatInterval, 1, 1000)) return 'Repeat interval must be a whole number from 1 to 1000.';
    if (this.frequency() === 'WEEKLY' && !this.form.days.length) return 'Select at least one weekday.';
    if (['MONTHLY', 'QUARTERLY', 'YEARLY'].includes(this.frequency()) && this.form.dayOfMonth !== null &&
      !this.integerBetween(this.form.dayOfMonth, 1, 31)) return 'Day of month must be a whole number from 1 to 31.';
    if (this.frequency() === 'YEARLY' && this.form.monthOfYear !== null && !this.integerBetween(this.form.monthOfYear, 1, 12)) return 'Select a valid month.';
    if (!['Never', 'Date', 'Occurrences'].includes(this.form.recurrenceEndType)) return 'Select how the recurrence ends.';
    if (this.form.recurrenceEndType === 'Occurrences' && !this.integerBetween(this.form.totalOccurrences, 1, 1000)) return 'Occurrence count must be a whole number from 1 to 1000.';
    if (this.form.recurrenceEndType === 'Date') {
      const date = new Date(`${this.form.endDate}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(this.form.endDate) || !Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 ||
        date.toISOString().slice(0, 10) !== this.form.endDate) return 'Enter a valid end date.';
      const schedule = this.selectedSchedule();
      if (schedule && this.form.endDate < schedule.startDate) return 'End date cannot be before the selected schedule start.';
    }
    return '';
  }

  private integerBetween(value: number | null, min: number, max: number): boolean {
    return value !== null && Number.isInteger(value) && value >= min && value <= max;
  }

  private emptyForm(): RecurrenceForm {
    return { recurrenceFrequencyId: null, repeatInterval: 1, days: [], dayOfMonth: null, monthOfYear: null,
      recurrenceEndType: 'Occurrences', endDate: '', totalOccurrences: 10 };
  }

}
