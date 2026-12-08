import { Component, DestroyRef, OnInit, computed, signal, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { MeetingSeriesService } from '../../../core/services/meeting-series.service';
import { MeetingSeries } from '../../../core/models/meeting-series.model';
import { MeetingModeService } from '../../../core/services/meeting-mode.service';
import { MeetingMode } from '../../../core/models/meeting-mode.model';
import { MeetingTypeService } from '../../../core/services/meeting-type.service';
import { MeetingType } from '../../../core/models/meeting-type.model';
import {
  FacilityChoices,
  FacilityOptionsService,
} from '../../../core/services/facility-options.service';

@Component({
  selector: 'app-meetings',
  standalone: false,
  templateUrl: './meetings.html',
  styleUrl: './meetings.css',
})
export class Meetings implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  private readonly facilityApi = inject(FacilityOptionsService);
  meetingSeries = signal<MeetingSeries[]>([]);
  meetingModes = signal<MeetingMode[]>([]);
  meetingTypes = signal<MeetingType[]>([]);
  facilities = signal<FacilityChoices | null>(null);
  loading = signal(false);
  loadingMasters = signal(false);
  errorMessage = signal('');
  formError = signal('');
  successMessage = signal('');
  showForm = signal(false);
  saving = signal(false);
  editingMeetingSeriesId = signal<number | null>(null);
  selectedFacilityId: number | null = null;
  private originalFacilityId = signal<number | null>(null);
  private editVersion?: string;
  private facilityVersion?: number;
  readonly formFacilities = computed(
    () =>
      this.facilities()?.facilities.filter((f) => f.active || f.id === this.originalFacilityId()) ??
      [],
  );
  meetingForm = this.emptyForm();
  constructor(
    private meetingSeriesService: MeetingSeriesService,
    private meetingModeService: MeetingModeService,
    private meetingTypeService: MeetingTypeService,
  ) {}
  private emptyForm() {
    return {
      meetingCodePrefix: '',
      title: '',
      meetingTypeId: 0,
      meetingModeId: 0,
      isRecurring: 'N',
      isActive: 'Y',
      createdBy: this.auth.user()?.employeeId ?? 0,
    };
  }
  ngOnInit() {
    this.loadMeetingSeries();
    this.loadMasters();
  }
  // Deactivated series are hidden unless asked for; they can then be restored.
  showInactive = signal(false);
  toggleInactive(on: boolean) { this.showInactive.set(on); this.loadMeetingSeries(); }
  restoreMeetingSeries(id: number) {
    if (this.saving() || this.showForm()) return;
    this.saving.set(true); this.errorMessage.set(''); this.successMessage.set('');
    this.meetingSeriesService.restore(id).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.saving.set(false))).subscribe({
      next: (r) => { if (r.success) { this.successMessage.set(r.message || 'Meeting series restored.'); this.loadMeetingSeries(); } else this.errorMessage.set(r.message || 'Unable to restore the meeting series.'); },
      error: (e) => this.errorMessage.set(e.error?.message || 'Unable to restore the meeting series.'),
    });
  }
  loadMeetingSeries() {
    this.loading.set(true);
    this.errorMessage.set('');
    this.meetingSeriesService
      .getAll(this.showInactive())
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (r) => {
          if (r.success) this.meetingSeries.set(r.data ?? []);
          else this.errorMessage.set(r.message || 'Unable to load meeting series.');
        },
        error: (e) =>
          this.errorMessage.set(
            e.error?.message || 'Unable to load meeting series. Refresh to retry.',
          ),
      });
  }
  refresh() {
    if (this.saving() || this.showForm()) return;
    this.loadMeetingSeries();
    this.loadMasters();
  }
  loadMasters() {
    this.loadingMasters.set(true);
    forkJoin({
      modes: this.meetingModeService.getAll(),
      types: this.meetingTypeService.getAll(),
      facilities: this.facilityApi.get(),
    })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.loadingMasters.set(false)),
      )
      .subscribe({
        next: (r) => {
          if (!r.modes.success || !r.types.success || !r.facilities.success || !r.facilities.data) {
            this.errorMessage.set('Unable to load meeting choices. Refresh to retry.');
            return;
          }
          this.meetingModes.set(r.modes.data ?? []);
          this.meetingTypes.set(r.types.data ?? []);
          this.facilities.set(r.facilities.data);
        },
        error: (e) => {
          this.facilities.set(null);
          this.errorMessage.set(
            e.error?.message || 'Unable to load meeting choices. Refresh to retry.',
          );
        },
      });
  }
  openCreateForm() {
    if (this.saving() || this.loading() || this.loadingMasters() || !this.facilities()) return;
    this.formError.set('');
    this.successMessage.set('');
    this.editingMeetingSeriesId.set(null);
    this.meetingForm = this.emptyForm();
    this.selectedFacilityId = null;
    this.originalFacilityId.set(null);
    this.editVersion = undefined;
    this.facilityVersion = this.facilities()!.structureVersion;
    this.showForm.set(true);
  }
  openEditForm(meeting: MeetingSeries) {
    if (this.saving() || this.loadingMasters() || !this.facilities()) return;
    this.formError.set('');
    this.successMessage.set('');
    this.editingMeetingSeriesId.set(meeting.meetingSeriesId);
    this.meetingForm = {
      meetingCodePrefix: meeting.meetingCodePrefix,
      title: meeting.title,
      meetingTypeId: meeting.meetingTypeId,
      meetingModeId: meeting.meetingModeId,
      isRecurring: meeting.isRecurring,
      isActive: meeting.isActive,
      createdBy: this.auth.user()?.employeeId ?? 0,
    };
    this.selectedFacilityId = meeting.facilityId ?? null;
    this.originalFacilityId.set(this.selectedFacilityId);
    this.editVersion = meeting.version;
    this.facilityVersion = meeting.facilityVersion;
    this.showForm.set(true);
  }
  cancelForm() {
    if (this.saving()) return;
    this.showForm.set(false);
    this.formError.set('');
  }
  saveMeeting() {
    if (this.saving() || !this.showForm() || this.loadingMasters() || !this.facilities()) return;
    this.formError.set('');
    this.successMessage.set('');
    if (!this.meetingForm.meetingCodePrefix.trim()) {
      this.formError.set('Please enter meeting code prefix.');
      return;
    }
    if (!this.meetingForm.title.trim()) {
      this.formError.set('Please enter meeting title.');
      return;
    }
    if (!this.meetingForm.meetingTypeId) {
      this.formError.set('Please select meeting type.');
      return;
    }
    if (!this.meetingForm.meetingModeId) {
      this.formError.set('Please select meeting mode.');
      return;
    }
    if (
      this.meetingForm.isRecurring === 'Y' &&
      this.meetingTypes().find((t) => t.meetingTypeId === this.meetingForm.meetingTypeId)
        ?.isRecurringAllowed !== 'Y'
    ) {
      this.formError.set('Recurring meetings are not allowed for the selected meeting type.');
      return;
    }
    const id = this.editingMeetingSeriesId();
    const body = {
      ...this.meetingForm,
      facilityId: this.selectedFacilityId,
      facilityVersion: this.facilityVersion,
      version: this.editVersion,
    };
    this.saving.set(true);
    const action = id
      ? this.meetingSeriesService.update(id, body)
      : this.meetingSeriesService.create(body);
    action
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (r) => {
          if (!r.success) {
            this.formError.set(r.message || 'Unable to save meeting series.');
            return;
          }
          this.showForm.set(false);
          this.editingMeetingSeriesId.set(null);
          this.successMessage.set(
            id
              ? 'Meeting series updated. Existing meetings keep their recorded facility.'
              : 'Meeting series created.',
          );
          this.loadMeetingSeries();
          this.loadMasters();
        },
        error: (e) =>
          this.formError.set(
            e.error?.message || 'Unable to save meeting series. Your entries are still here.',
          ),
      });
  }
  onMeetingTypeChange() {
    if (
      this.meetingTypes().find((t) => t.meetingTypeId === this.meetingForm.meetingTypeId)
        ?.isRecurringAllowed !== 'Y'
    )
      this.meetingForm.isRecurring = 'N';
  }
  deleteMeetingSeries(id: number) {
    if (
      this.saving() ||
      this.showForm() ||
      !confirm('Deactivate this meeting series? Existing meetings remain available.')
    )
      return;
    this.saving.set(true);
    this.errorMessage.set('');
    this.meetingSeriesService
      .delete(id)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (r) => {
          if (r.success) {
            this.meetingSeries.update((rows) => this.showInactive() ? rows.map((m) => m.meetingSeriesId === id ? { ...m, isActive: 'N' } : m) : rows.filter((m) => m.meetingSeriesId !== id));
            this.successMessage.set('Meeting series deactivated.');
          } else this.errorMessage.set(r.message || 'Unable to deactivate meeting series.');
        },
        error: (e) =>
          this.errorMessage.set(e.error?.message || 'Unable to deactivate meeting series.'),
      });
  }
}
