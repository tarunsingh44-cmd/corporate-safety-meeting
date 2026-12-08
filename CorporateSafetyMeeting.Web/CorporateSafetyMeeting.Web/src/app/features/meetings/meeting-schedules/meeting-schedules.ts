import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, finalize } from 'rxjs';
import { ApiResponse } from '../../../core/models/api-response.model';
import { MeetingSeries } from '../../../core/models/meeting-series.model';
import { CreateMeetingSchedule, MeetingSchedule } from '../../../core/models/meeting-schedule.model';
import { MeetingScheduleService } from '../../../core/services/meeting-schedule.service';
import { MeetingSeriesService } from '../../../core/services/meeting-series.service';
import { MeetingModeService } from '../../../core/services/meeting-mode.service';
import { MeetingMode } from '../../../core/models/meeting-mode.model';
import { timeZoneChoices, timeZoneLabel } from '../../../core/time-zones';
import { apiErrorMessage } from '../../../core/api-error';

interface ScheduleForm {
  meetingSeriesId: number | null;
  startDate: string;
  startTime: string;
  endTime: string;
  timeZone: string;
  physicalLocation: string;
  onlineMeetingEnabled: 'Y' | 'N';
}

@Component({
  selector: 'app-meeting-schedules',
  standalone: false,
  templateUrl: './meeting-schedules.html',
  styleUrl: './meeting-schedules.css'
})
export class MeetingSchedules implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  readonly schedules = signal<MeetingSchedule[]>([]);
  readonly series = signal<MeetingSeries[]>([]);
  readonly loading = signal(false);
  readonly loadingSeries = signal(false);
  readonly saving = signal(false);
  readonly deactivatingId = signal<number | null>(null);
  readonly busy = computed(() => this.saving() || this.deactivatingId() !== null);
  readonly errorMessage = signal('');
  readonly seriesError = signal('');
  readonly formError = signal('');
  readonly successMessage = signal('');
  readonly showForm = signal(false);
  readonly editingSchedule = signal<MeetingSchedule | null>(null);
  readonly unavailableSeries = computed(() => {
    const schedule = this.editingSchedule();
    return schedule && !this.series().some(item => item.meetingSeriesId === schedule.meetingSeriesId)
      ? schedule : null;
  });
  form: ScheduleForm = this.emptyForm();
  // The form follows the series' meeting mode: online attendance is set for you and the location is
  // required only for physical or hybrid meetings, so the saved combination is always one the API accepts.
  private readonly modeService = inject(MeetingModeService);
  readonly modes = signal<MeetingMode[]>([]);
  zones = timeZoneChoices().map(zone => ({ zone, label: timeZoneLabel(zone) }));
  mode(): string {
    const series = this.series().find(item => item.meetingSeriesId === this.form.meetingSeriesId);
    return this.modes().find(m => m.meetingModeId === series?.meetingModeId)?.meetingModeName.trim().toLowerCase() ?? '';
  }
  modeLabel(): string { return this.modes().find(m => m.meetingModeName.trim().toLowerCase() === this.mode())?.meetingModeName ?? ''; }
  needsLocation(): boolean { return this.mode() === 'physical' || this.mode() === 'hybrid'; }
  seriesChanged(): void {
    const mode = this.mode();
    if (mode === 'physical') this.form.onlineMeetingEnabled = 'N';
    else if (mode === 'online' || mode === 'hybrid') this.form.onlineMeetingEnabled = 'Y';
  }

  constructor(
    private readonly scheduleService: MeetingScheduleService,
    private readonly seriesService: MeetingSeriesService
  ) {}

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    if (this.busy() || this.loading() || this.loadingSeries()) return;
    this.loadSchedules();
    this.loadSeries();
  }

  // Deactivated schedules are hidden unless asked for; they can then be restored.
  readonly showInactive = signal(false);
  toggleInactive(on: boolean): void { this.showInactive.set(on); this.loadSchedules(); }
  restoreSchedule(schedule: MeetingSchedule): void {
    if (this.busy() || this.loading()) return;
    this.errorMessage.set(''); this.successMessage.set(''); this.deactivatingId.set(schedule.meetingScheduleId);
    this.scheduleService.restore(schedule.meetingScheduleId).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.deactivatingId.set(null))).subscribe({
      next: response => {
        if (!response.success) { this.errorMessage.set(response.message || 'Unable to restore the schedule.'); return; }
        this.successMessage.set(response.message || 'Schedule restored.'); this.loadSchedules();
      },
      error: error => this.errorMessage.set(apiErrorMessage(error, 'Unable to restore the schedule.'))
    });
  }

  private loadSchedules(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.scheduleService.getAll(this.showInactive()).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false))
    ).subscribe({
      next: response => {
        if (response.success) {
          this.schedules.set(response.data ?? []);
        } else {
          this.errorMessage.set(response.message || 'Unable to load schedules.');
        }
      },
      error: error => this.errorMessage.set(apiErrorMessage(error, 'Unable to load schedules.'))
    });
  }

  private loadSeries(): void {
    this.modeService.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => this.modes.set(response.success ? (response.data ?? []) : []),
      error: () => this.modes.set([])
    });
    this.loadingSeries.set(true);
    this.seriesError.set('');
    this.seriesService.getAll().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loadingSeries.set(false))
    ).subscribe({
      next: response => {
        this.series.set(response.success ? (response.data ?? []).filter(item => item.isActive === 'Y') : []);
        if (!response.success) {
          this.seriesError.set(response.message || 'Unable to load meeting series.');
        }
      },
      error: error => {
        this.series.set([]);
        this.seriesError.set(apiErrorMessage(error, 'Unable to load meeting series.'));
      }
    });
  }

  openCreateForm(): void {
    if (this.busy()) return;
    this.editingSchedule.set(null);
    this.form = this.emptyForm();
    this.openForm();
  }

  openEditForm(schedule: MeetingSchedule): void {
    if (this.busy()) return;
    this.editingSchedule.set(schedule);
    this.form = {
      meetingSeriesId: schedule.meetingSeriesId,
      startDate: schedule.startDate,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      timeZone: schedule.timeZone ?? 'Asia/Kolkata',
      physicalLocation: schedule.physicalLocation ?? '',
      onlineMeetingEnabled: schedule.onlineMeetingEnabled
    };
    this.openForm();
  }

  cancelForm(): void {
    if (this.busy()) return;
    this.showForm.set(false);
    this.editingSchedule.set(null);
    this.formError.set('');
  }

  saveSchedule(): void {
    if (this.busy() || this.loading() || this.loadingSeries()) return;
    this.formError.set('');
    this.successMessage.set('');
    const validationError = this.validate();
    if (validationError) {
      this.formError.set(validationError);
      return;
    }

    // Snapshot the form; an update response has no data, so reload the saved list.
    const request: CreateMeetingSchedule = {
      meetingSeriesId: this.form.meetingSeriesId!,
      startDate: this.form.startDate,
      startTime: this.normalizeTime(this.form.startTime),
      endTime: this.normalizeTime(this.form.endTime),
      timeZone: this.form.timeZone.trim(),
      physicalLocation: this.form.physicalLocation.trim() || null,
      onlineMeetingEnabled: this.form.onlineMeetingEnabled
    };
    const editing = this.editingSchedule();
    const operation: Observable<ApiResponse<MeetingSchedule | null>> = editing
      ? this.scheduleService.update(editing.meetingScheduleId, request)
      : this.scheduleService.create(request);

    this.saving.set(true);
    operation.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false))
    ).subscribe({
      next: response => {
        if (!response.success) {
          this.formError.set(response.message || 'Unable to save the schedule.');
          return;
        }
        this.showForm.set(false);
        this.editingSchedule.set(null);
        this.successMessage.set(editing ? 'Schedule updated successfully.' : 'Schedule created successfully.');
        this.loadSchedules();
      },
      error: error => this.formError.set(apiErrorMessage(error, 'Unable to save the schedule.'))
    });
  }

  deactivateSchedule(schedule: MeetingSchedule): void {
    if (this.busy() || this.loading()) return;
    if (!window.confirm(`Deactivate the schedule for "${schedule.meetingTitle || 'this meeting'}" on ${schedule.startDate}?`)) return;

    this.errorMessage.set('');
    this.successMessage.set('');
    this.deactivatingId.set(schedule.meetingScheduleId);
    this.scheduleService.deactivate(schedule.meetingScheduleId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.deactivatingId.set(null))
    ).subscribe({
      next: response => {
        if (!response.success) {
          this.errorMessage.set(response.message || 'Unable to deactivate the schedule.');
          return;
        }
        this.schedules.update(items => this.showInactive() ? items.map(item => item.meetingScheduleId === schedule.meetingScheduleId ? { ...item, isActive: 'N' } : item)
          : items.filter(item => item.meetingScheduleId !== schedule.meetingScheduleId));
        if (this.editingSchedule()?.meetingScheduleId === schedule.meetingScheduleId) {
          this.showForm.set(false);
          this.editingSchedule.set(null);
        }
        this.successMessage.set('Schedule deactivated successfully.');
      },
      error: error => this.errorMessage.set(apiErrorMessage(error, 'Unable to deactivate the schedule.'))
    });
  }

  private openForm(): void {
    this.zones = timeZoneChoices(this.form.timeZone).map(zone => ({ zone, label: timeZoneLabel(zone) }));
    this.seriesChanged();
    this.formError.set('');
    this.successMessage.set('');
    this.showForm.set(true);
  }

  private emptyForm(): ScheduleForm {
    return {
      meetingSeriesId: null, startDate: '', startTime: '', endTime: '',
      timeZone: 'Asia/Kolkata', physicalLocation: '', onlineMeetingEnabled: 'N'
    };
  }

  private normalizeTime(value: string): string {
    return value.length === 5 ? `${value}:00` : value;
  }

  private timeInSeconds(value: string): number {
    const [hours, minutes, seconds = '0'] = value.split(':');
    return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  }

  private validate(): string {
    if (this.seriesError() || !this.series().some(item => item.meetingSeriesId === this.form.meetingSeriesId)) {
      return 'Please select an active meeting series.';
    }
    const date = new Date(`${this.form.startDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.form.startDate) || !Number.isFinite(date.getTime()) ||
        date.getUTCFullYear() < 1 || date.toISOString().slice(0, 10) !== this.form.startDate) {
      return 'Please enter a valid meeting date.';
    }
    const timePattern = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,7})?)?$/;
    if (!timePattern.test(this.form.startTime) || !timePattern.test(this.form.endTime)) {
      return 'Please enter valid start and end times.';
    }
    if (this.timeInSeconds(this.form.endTime) <= this.timeInSeconds(this.form.startTime)) {
      return 'End time must be later than start time on the same day.';
    }
    const timeZone = this.form.timeZone.trim();
    if (!timeZone || timeZone.length > 100) return 'Please enter a time zone, such as Asia/Kolkata.';
    try {
      new Intl.DateTimeFormat('en', { timeZone });
    } catch {
      return 'Please enter a valid time zone, such as Asia/Kolkata.';
    }
    if (this.form.physicalLocation.trim().length > 250) return 'Location must be 250 characters or fewer.';
    if (!['Y', 'N'].includes(this.form.onlineMeetingEnabled)) return 'Please select whether online attendance is enabled.';
    if (this.needsLocation() && !this.form.physicalLocation.trim()) return `Enter a physical location for this ${this.modeLabel().toLowerCase()} meeting.`;
    return '';
  }

}
