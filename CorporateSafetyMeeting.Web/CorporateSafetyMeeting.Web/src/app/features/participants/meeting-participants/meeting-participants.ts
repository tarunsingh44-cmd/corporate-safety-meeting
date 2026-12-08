import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FacilityChoice, FacilityOptionsService } from '../../../core/services/facility-options.service';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, finalize, forkJoin, map } from 'rxjs';
import { MeetingParticipantService } from '../../../core/services/meeting-participant.service';
import { MeetingOccurrenceService } from '../../../core/services/meeting-occurrence.service';
import { MeetingLookupService } from '../../../core/services/meeting-lookup.service';
import { MeetingParticipant, NamedMeetingLookup } from '../../../core/models/meeting-participant.model';
import { MeetingOccurrence } from '../../../core/models/meeting-occurrence.model';
import { EmployeeLookup } from '../../../core/models/meeting-recurrence.model';
import { CreateMeetingParticipant } from '../../../core/models/create-meeting-participant.model';
import { ApiResponse } from '../../../core/models/api-response.model';
import { AuthService } from '../../../core/services/auth.service';
import { PlannerService, SeriesPeople, SeriesPerson } from '../../../core/services/planner.service';
import { apiErrorMessage } from '../../../core/api-error';

@Component({
  selector: 'app-meeting-participants', standalone: false,
  templateUrl: './meeting-participants.html', styleUrl: './meeting-participants.css'
})
export class MeetingParticipants implements OnInit {
  readonly auth = inject(AuthService);
  private readonly facilityApi=inject(FacilityOptionsService);
  readonly facilities=signal<FacilityChoice[]>([]);
  readonly facilityFilter=signal<number|null>(null);
  readonly employeeChoices=computed(()=>{
    if(this.editing()||!this.facilityFilter())return this.employees();
    const ids=new Set(this.facilities().filter(f=>f.active&&(f.id===this.facilityFilter()||f.ancestorIds.includes(this.facilityFilter()!))).map(f=>f.id));
    return this.employees().filter(e=>e.facilityIds?.some(id=>ids.has(id)));
  });
  filterFacility(id:number|null){this.facilityFilter.set(id);if(!this.editing()&&!this.employeeChoices().some(e=>e.employeeId===this.form.employeeId))this.form.employeeId=null;}

  private readonly destroyRef = inject(DestroyRef);
  private readonly service = inject(MeetingParticipantService);
  private readonly occurrenceService = inject(MeetingOccurrenceService);
  private readonly lookupService = inject(MeetingLookupService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planner = inject(PlannerService);

  // ---- Add several people at once, and the series default list ----
  readonly adding = signal(false);
  readonly picked = signal<number[]>([]);
  readonly bulkError = signal('');
  readonly copyFrom = signal<number | null>(null);
  readonly seriesPeople = signal<SeriesPeople | null>(null);
  bulk = { roleId: null as number | null, isRequired: 'Y', scope: 'meeting' as 'meeting' | 'series' };
  // Active participants cannot be picked again; removed ones can (they are restored with their original record).
  readonly inMeeting = computed(() => new Map(this.activeParticipants().map(p => [p.employeeId, 'Already in this meeting'] as [number, string])));
  readonly otherMeetings = computed(() => this.occurrences().filter(o => o.meetingOccurrenceId !== this.occurrenceId()));
  private listRequest?: Subscription;
  private requestedOccurrence: number | null = null;
  readonly occurrences = signal<MeetingOccurrence[]>([]);
  readonly employees = signal<EmployeeLookup[]>([]);
  readonly roles = signal<NamedMeetingLookup[]>([]);
  readonly invitations = signal<NamedMeetingLookup[]>([]);
  readonly attendance = signal<NamedMeetingLookup[]>([]);
  readonly participants = signal<MeetingParticipant[]>([]);
  readonly occurrenceId = signal<number | null>(null);
  readonly selectedOccurrence = computed(() => this.occurrences().find(item => item.meetingOccurrenceId === this.occurrenceId()));
  readonly activeParticipants = computed(() => this.participants().filter(item => item.isDeleted === 'N'));
  readonly removedParticipants = computed(() => this.participants().filter(item => item.isDeleted === 'Y'));
  readonly requiredCount = computed(() => this.activeParticipants().filter(item => item.isRequired === 'Y').length);
  readonly view = signal<'active' | 'removed'>('active');
  readonly search = signal('');
  readonly visibleParticipants = computed(() => {
    const query = this.search().trim().toLowerCase();
    return (this.view() === 'active' ? this.activeParticipants() : this.removedParticipants()).filter(item =>
      [item.employeeName, item.employeeCode, item.participantRoleName].join(' ').toLowerCase().includes(query));
  });
  readonly loading = signal(false);
  readonly loadingParticipants = signal(false);
  readonly ready = signal(false);
  readonly listReady = signal(false);
  readonly action = signal<'saving' | 'removing' | 'restoring' | null>(null);
  readonly busy = computed(() => this.loading() || this.loadingParticipants() || this.action() !== null);
  readonly errorMessage = signal('');
  readonly listError = signal('');
  readonly formError = signal('');
  readonly actionError = signal('');
  readonly successMessage = signal('');
  readonly showForm = signal(false);
  readonly editing = signal<MeetingParticipant | null>(null);
  readonly actorId = signal<number | null>(this.auth.user()?.employeeId ?? null);
  form = this.emptyForm();

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const value = Number(params.get('occurrenceId'));
      this.requestedOccurrence = Number.isSafeInteger(value) && value > 0 ? value : null;
      if (this.ready() && this.requestedOccurrence !== this.occurrenceId()) this.applyContext(this.requestedOccurrence);
    });
    this.loadFacilities();this.loadContext();
  }
  private loadFacilities(){this.facilityApi.get().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({next:r=>{if(r.success)this.facilities.set(r.data?.facilities??[]);},error:()=>{this.facilities.set([]);this.facilityFilter.set(null);}});}

  refresh(): void {
    if (this.busy() || this.showForm()) return;
    this.loadFacilities();this.loadContext();
  }

  private loadContext(): void {
    this.loading.set(true); this.ready.set(false); this.errorMessage.set('');
    this.listRequest?.unsubscribe(); this.listReady.set(false);
    forkJoin({
      occurrences: this.occurrenceService.getAll(), employees: this.lookupService.getEmployees(),
      roles: this.lookupService.getParticipantRoles(), invitations: this.lookupService.getInvitationStatuses(),
      attendance: this.lookupService.getAttendanceStatuses()
    }).pipe(map(result => {
      for (const response of Object.values(result))
        if (!response.success || !Array.isArray(response.data)) throw new Error(response.message || 'Unable to load participant choices.');
      return result;
    }), takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))).subscribe({
      next: result => {
        this.occurrences.set([...result.occurrences.data].filter(item => item.canManageParticipants !== false).sort((a, b) => b.scheduledStartDateTime.localeCompare(a.scheduledStartDateTime)));
        this.employees.set(result.employees.data!); this.roles.set(result.roles.data!);
        this.invitations.set(result.invitations.data!); this.attendance.set(result.attendance.data!);
        if (!this.employees().some(item => item.employeeId === this.actorId())) this.actorId.set(null);
        this.ready.set(true); this.applyContext(this.requestedOccurrence);
      },
      error: error => this.errorMessage.set(apiErrorMessage(error, 'Unable to load participant choices. Use Refresh to retry.'))
    });
  }

  selectOccurrence(id: number | null): void {
    if (this.busy() || this.showForm() || !this.ready()) return;
    this.requestedOccurrence = id; this.applyContext(id);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { occurrenceId: id }, queryParamsHandling: 'merge' });
  }

  private applyContext(id: number | null): void {
    this.listRequest?.unsubscribe();
    this.occurrenceId.set(id); this.participants.set([]); this.listReady.set(false);
    this.showForm.set(false); this.editing.set(null); this.search.set(''); this.view.set('active');
    this.actionError.set(''); this.successMessage.set(''); this.listError.set('');
    if (id !== null && !this.selectedOccurrence()) {
      this.listError.set('This meeting occurrence is unavailable. Select another meeting.'); return;
    }
    this.adding.set(false); this.seriesPeople.set(null);
    if (id !== null) { this.loadParticipants(); this.loadSeriesPeople(); }
  }

  private loadParticipants(): void {
    const id = this.occurrenceId();
    if (id === null) return;
    this.listRequest?.unsubscribe();
    // A reload after a change keeps the list on screen; switching meetings (applyContext) clears it first.
    this.loadingParticipants.set(true); this.listError.set('');
    this.listRequest = this.service.getByOccurrence(id, true).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.loadingParticipants.set(false))
    ).subscribe({
      next: response => {
        if (!response.success || !Array.isArray(response.data)) {
          this.listReady.set(false); this.listError.set(response.message || 'Unable to load participants.'); return;
        }
        this.participants.set(response.data); this.listReady.set(true);
      },
      error: error => { this.listReady.set(false); this.listError.set(apiErrorMessage(error, 'Unable to load participants. Use Refresh to retry.')); }
    });
  }

  private loadSeriesPeople(): void {
    const seriesId = this.selectedOccurrence()?.meetingSeriesId;
    if (!seriesId) return;
    this.planner.seriesPeople(seriesId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => { if (response.success && response.data && response.data.meetingSeriesId === this.selectedOccurrence()?.meetingSeriesId) this.seriesPeople.set(response.data); },
      error: () => this.seriesPeople.set(null),
    });
  }

  openBulk(): void {
    if (!this.canAct() || this.showForm() || this.adding()) return;
    this.picked.set([]); this.copyFrom.set(null); this.bulkError.set(''); this.successMessage.set('');
    this.bulk = { roleId: this.roles().find(r => r.name === 'Participant')?.id ?? this.roles()[0]?.id ?? null, isRequired: 'Y', scope: 'meeting' };
    this.adding.set(true);
    setTimeout(() => document.getElementById('bulk-people-search')?.focus());
  }
  closeBulk(): void { if (this.action() === null) { this.adding.set(false); this.bulkError.set(''); } }

  // Ticks everyone from another meeting who is not already on this one.
  copyPeople(id: number | null): void {
    this.copyFrom.set(id);
    if (id === null) return;
    this.service.getByOccurrence(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (!response.success || !Array.isArray(response.data)) { this.bulkError.set(response.message || 'Unable to load that meeting.'); return; }
        const here = this.inMeeting(); const active = new Set(this.employees().map(e => e.employeeId));
        const ids = response.data.filter(p => p.isDeleted === 'N' && !here.has(p.employeeId) && active.has(p.employeeId)).map(p => p.employeeId);
        this.picked.update(list => [...new Set([...list, ...ids])]);
        this.bulkError.set(ids.length ? '' : 'Everyone from that meeting is already here.');
      },
      error: error => this.bulkError.set(apiErrorMessage(error, 'Unable to load that meeting.')),
    });
  }

  addPeople(): void {
    const occurrence = this.selectedOccurrence();
    if (!occurrence || this.action() !== null) return;
    if (!this.picked().length) { this.bulkError.set('Tick at least one person.'); return; }
    if (!this.bulk.roleId) { this.bulkError.set('Choose a role.'); return; }
    const body = { employeeIds: this.picked(), participantRoleId: this.bulk.roleId, isRequired: this.bulk.isRequired };
    const request = this.bulk.scope === 'series'
      ? this.planner.addSeriesPeople(occurrence.meetingSeriesId, { ...body, applyToUpcoming: true })
      : this.planner.addMeetingPeople(occurrence.meetingOccurrenceId, body);
    this.action.set('saving'); this.bulkError.set('');
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.action.set(null))).subscribe({
      next: response => {
        if (!response.success) { this.bulkError.set(response.message || 'Unable to add people.'); return; }
        this.adding.set(false); this.successMessage.set(response.message);
        this.loadParticipants(); this.loadSeriesPeople();
      },
      error: error => this.bulkError.set(apiErrorMessage(error, 'Unable to add people. Your selection is still here; please retry.')),
    });
  }

  removeDefault(person: SeriesPerson): void {
    const list = this.seriesPeople();
    if (!list || this.action() !== null) return;
    if (!window.confirm(`Take ${person.employeeName} off the default list? They stay on meetings that already exist, but new meetings will not include them.`)) return;
    this.action.set('removing'); this.actionError.set(''); this.successMessage.set('');
    this.planner.removeSeriesPerson(list.meetingSeriesId, person.employeeId)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.action.set(null))).subscribe({
        next: response => { if (response.success) { this.successMessage.set(response.message); this.loadSeriesPeople(); } else this.actionError.set(response.message || 'Unable to update the default list.'); },
        error: error => this.actionError.set(apiErrorMessage(error, 'Unable to update the default list.')),
      });
  }

  openCreateForm(): void {
    if (!this.canAct() || this.showForm() || this.adding()) return;
    this.editing.set(null); this.form = this.emptyForm();
    this.formError.set(''); this.successMessage.set(''); this.showForm.set(true);
  }

  openEditForm(item: MeetingParticipant): void {
    if (!this.canAct() || this.showForm() || item.isDeleted !== 'N' || item.meetingOccurrenceId !== this.occurrenceId()) return;
    this.editing.set(item);
    this.form = { employeeId: item.employeeId, participantRoleId: item.participantRoleId,
      invitationStatusId: item.invitationStatusId, attendanceStatusId: item.attendanceStatusId ?? null,
      isRequired: item.isRequired, remarks: item.remarks ?? '' };
    this.formError.set(''); this.successMessage.set(''); this.showForm.set(true);
  }

  cancelForm(): void {
    if (this.busy()) return;
    this.showForm.set(false); this.editing.set(null); this.formError.set('');
  }

  canAct(): boolean {
    return this.ready() && this.listReady() && !this.busy() && !!this.selectedOccurrence() &&
      this.employees().some(item => item.employeeId === this.actorId());
  }

  save(): void {
    if (!this.canAct() || !this.showForm()) return;
    const original = this.editing();
    let error = '';
    if (!original && !this.employees().some(item => item.employeeId === this.form.employeeId)) error = 'Select an active employee.';
    else if (!this.validSelection(this.roles(), this.form.participantRoleId, original?.participantRoleId)) error = 'Select an active participant role.';
    else if (!this.validSelection(this.invitations(), this.form.invitationStatusId, original?.invitationStatusId)) error = 'Select an active invitation status.';
    else if (this.form.attendanceStatusId !== null && !this.validSelection(this.attendance(), this.form.attendanceStatusId, original?.attendanceStatusId)) error = 'Select an active attendance status.';
    else if (!['Y', 'N'].includes(this.form.isRequired)) error = 'Select whether attendance is required.';
    else if (this.form.remarks.trim().length > 500) error = 'Remarks must be 500 characters or fewer.';
    const duplicate = this.participants().find(item => item.employeeId === this.form.employeeId && item.meetingParticipantId !== original?.meetingParticipantId);
    if (!error && duplicate) error = duplicate.isDeleted === 'Y'
      ? 'This employee was removed. Cancel this form and use Restore in Removed participants.'
      : 'This employee is already a participant in this meeting.';
    this.formError.set(error);
    if (error) return;
    const body: CreateMeetingParticipant = {
      meetingOccurrenceId: this.occurrenceId()!, employeeId: original?.employeeId ?? this.form.employeeId!,
      participantRoleId: this.form.participantRoleId!, invitationStatusId: this.form.invitationStatusId!,
      attendanceStatusId: this.form.attendanceStatusId, isRequired: this.form.isRequired,
      remarks: this.form.remarks.trim() || null, createdBy: original?.createdBy ?? this.actorId()!,
      ...(original ? { modifiedBy: this.actorId()! } : {})
    };
    this.action.set('saving');
    const request: Observable<ApiResponse<unknown>> = original ? this.service.update(original.meetingParticipantId, body) : this.service.create(body);
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.action.set(null))).subscribe({
      next: response => {
        if (!response.success) { this.formError.set(response.message || 'Unable to save participant.'); return; }
        this.showForm.set(false); this.editing.set(null);
        this.successMessage.set(original ? 'Participant updated.' : 'Participant added. No invitation has been sent.');
        this.loadParticipants();
      },
      error: error => this.formError.set(apiErrorMessage(error, 'Unable to save participant.'))
    });
  }

  remove(item: MeetingParticipant): void {
    if (!this.canAct() || this.showForm() || item.isDeleted !== 'N' || item.meetingOccurrenceId !== this.occurrenceId()) return;
    if (!window.confirm('Remove ' + item.employeeName + ' from this meeting? Their record and attendance will be kept for restoration.')) return;
    this.mutate(this.service.delete(item.meetingParticipantId, this.actorId()!), 'removing', 'Participant removed. You can restore them from Removed participants.');
  }

  restore(item: MeetingParticipant): void {
    if (!this.canAct() || this.showForm() || item.isDeleted !== 'Y' || item.meetingOccurrenceId !== this.occurrenceId()) return;
    this.mutate(this.service.restore(item.meetingParticipantId, this.actorId()!), 'restoring', 'Participant restored with their original record and attendance.');
  }

  private mutate(request: Observable<ApiResponse<unknown>>, action: 'removing' | 'restoring', message: string): void {
    this.action.set(action); this.actionError.set(''); this.successMessage.set('');
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.action.set(null))).subscribe({
      next: response => {
        if (!response.success) { this.actionError.set(response.message || 'Unable to update participant.'); return; }
        this.successMessage.set(message); this.loadParticipants();
      },
      error: error => this.actionError.set(apiErrorMessage(error, 'Unable to update participant.'))
    });
  }

  available(items: NamedMeetingLookup[], id: number | null): boolean { return items.some(item => item.id === id); }

  private validSelection(items: NamedMeetingLookup[], id: number | null, original?: number | null): boolean {
    return id !== null && (this.available(items, id) || id === original);
  }

  private emptyForm() {
    return { employeeId: null as number | null, participantRoleId: null as number | null,
      invitationStatusId: null as number | null, attendanceStatusId: null as number | null, isRequired: 'Y', remarks: '' };
  }

}
