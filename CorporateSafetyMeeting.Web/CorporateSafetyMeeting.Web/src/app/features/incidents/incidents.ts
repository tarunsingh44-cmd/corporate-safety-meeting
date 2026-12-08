import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import {
  IncidentHistoryEntry, IncidentInput, IncidentMeeting, IncidentOptions, IncidentPersonOption, IncidentRecord, IncidentStatus, IncidentsService,
} from '../../core/services/incidents.service';

type Tag = 'Reporter' | 'Witness' | 'Involved' | 'Added';
interface Candidate { employeeId: number; employeeName: string; employeeCode: string; tag: Tag; selected: boolean; }
interface MeetingForm {
  title: string; meetingModeId: number | null; date: string; startTime: string; endTime: string;
  timeZone: string; physicalLocation: string; hostEmployeeId: number | null;
}
/** A status change being confirmed: closing needs the outcome, reopening a closed report needs a reason. */
interface StatusDraft { incident: IncidentRecord; target: IncidentStatus; }

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localNow = () => { const d = new Date(); return `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const emptyReport = (): IncidentInput => ({
  title: '', incidentType: '', severity: '', occurredOn: localNow(), location: '', description: '',
  immediateAction: '', reportedBy: null, witnessIds: [], involvedIds: [], facilityId: null,
});

@Component({ selector: 'app-incidents', standalone: false, templateUrl: './incidents.html', styleUrl: './incidents.css' })
export class IncidentsPage implements OnInit {
  private readonly api = inject(IncidentsService);
  private readonly destroy = inject(DestroyRef);

  readonly options = signal<IncidentOptions | null>(null);
  readonly incidents = signal<IncidentRecord[]>([]);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly reporting = signal(false);
  /** The report being corrected, or null while a new report is written. */
  readonly editing = signal<IncidentRecord | null>(null);
  readonly search = signal('');
  readonly filter = signal<'all' | IncidentStatus>('all');

  // Create-meeting state (administrators and the facility's organizers).
  readonly planning = signal<IncidentRecord | null>(null);
  readonly candidates = signal<Candidate[]>([]);
  readonly created = signal<IncidentMeeting | null>(null);
  readonly meetingError = signal('');
  meeting: MeetingForm = this.emptyMeeting();
  addPerson: number | null = null;

  // Status change and history.
  readonly statusDraft = signal<StatusDraft | null>(null);
  readonly statusError = signal('');
  statusNote = '';
  readonly history = signal<Record<number, IncidentHistoryEntry[]>>({});

  report = emptyReport();
  witnessPick: number | null = null;
  involvedPick: number | null = null;

  readonly maxOccurred = localNow();
  readonly people = computed(() => this.options()?.people ?? []);
  private readonly names = computed(() => new Map(this.people().map(p => [p.employeeId, p])));
  readonly count = (status: IncidentStatus) => this.incidents().filter(i => i.status === status).length;
  readonly visible = computed(() => {
    const text = this.search().trim().toLowerCase();
    return this.incidents().filter(i => (this.filter() === 'all' || i.status === this.filter()) &&
      [i.incidentNumber, i.title, i.incidentType, i.severity, i.location, i.facilityPath, i.reportedByName, ...i.people.map(p => p.employeeName)]
        .join(' ').toLowerCase().includes(text));
  });
  /** Facilities offered in the form. Organizers correcting a report they manage keep it within their own facilities. */
  readonly facilityChoices = computed(() => {
    const all = this.options()?.facilities ?? [], managed = this.options()?.managedFacilityIds, editing = this.editing();
    return editing?.canManage && managed ? all.filter(f => managed.includes(f.id)) : all;
  });
  selectedCount(): number {
    const ids = new Set(this.candidates().filter(c => c.selected).map(c => c.employeeId));
    if (this.meeting.hostEmployeeId) ids.add(this.meeting.hostEmployeeId);
    return ids.size;
  }
  readonly addable = computed(() => {
    const listed = new Set(this.candidates().map(c => c.employeeId));
    return this.people().filter(p => !listed.has(p.employeeId));
  });

  ngOnInit(): void { this.load(); }

  load(): void {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    forkJoin({ options: this.api.options(), list: this.api.list() })
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ options, list }) => {
          if (!options.success || !options.data || !list.success) { this.error.set(list.message || options.message || 'Unable to load incidents.'); return; }
          this.options.set(options.data); this.incidents.set(list.data ?? []); this.history.set({}); this.ready.set(true);
        },
        error: e => this.error.set(e.error?.message || 'Unable to load incidents. Check the API and retry.'),
      });
  }

  hasMeeting(i: IncidentRecord): boolean { return !!i.meetingOccurrenceId && i.meetingStatus !== 'Cancelled'; }
  witnesses(i: IncidentRecord) { return i.people.filter(p => p.involvement === 'Witness'); }
  involved(i: IncidentRecord) { return i.people.filter(p => p.involvement === 'Involved'); }
  person(id: number): IncidentPersonOption | undefined { return this.names().get(id); }
  private replace(row: IncidentRecord): void {
    this.incidents.update(rows => rows.some(r => r.incidentId === row.incidentId) ? rows.map(r => r.incidentId === row.incidentId ? row : r) : [row, ...rows]);
    if (row.history) this.history.update(h => ({ ...h, [row.incidentId]: row.history! }));
  }
  private closePanels(): void {
    this.success.set(''); this.error.set(''); this.created.set(null); this.planning.set(null); this.statusDraft.set(null); this.reporting.set(false);
  }

  // ---- Report form (new report or correction) ----
  openReport(): void {
    if (this.busy() || !this.ready()) return;
    this.closePanels();
    this.report = { ...emptyReport(), reportedBy: this.options()?.currentEmployeeId ?? null, facilityId: this.options()?.defaultFacilityId ?? null };
    this.editing.set(null); this.reporting.set(true);
  }
  openEdit(incident: IncidentRecord): void {
    if (this.busy() || !incident.canEdit) return;
    this.closePanels();
    this.report = {
      title: incident.title, incidentType: incident.incidentType, severity: incident.severity, occurredOn: incident.occurredOn.slice(0, 16),
      location: incident.location ?? '', description: incident.description, immediateAction: incident.immediateAction ?? '', reportedBy: incident.reportedBy,
      witnessIds: this.witnesses(incident).map(p => p.employeeId), involvedIds: this.involved(incident).map(p => p.employeeId), facilityId: incident.facilityId,
    };
    this.editing.set(incident); this.reporting.set(true);
    setTimeout(() => document.getElementById('incident-title')?.focus());
  }
  cancelReport(): void { if (!this.busy()) { this.reporting.set(false); this.editing.set(null); this.error.set(''); } }
  available(): IncidentPersonOption[] {
    const taken = new Set([...this.report.witnessIds, ...this.report.involvedIds, this.report.reportedBy ?? this.options()?.currentEmployeeId ?? 0]);
    return this.people().filter(p => !taken.has(p.employeeId));
  }
  addTo(list: 'witnessIds' | 'involvedIds', id: number | null): void {
    if (id && !this.report[list].includes(id)) this.report[list] = [...this.report[list], id];
    setTimeout(() => { this.witnessPick = null; this.involvedPick = null; });
  }
  removeFrom(list: 'witnessIds' | 'involvedIds', id: number): void { this.report[list] = this.report[list].filter(x => x !== id); }
  reporterChanged(id: number | null): void {
    this.report.reportedBy = id;
    this.report.witnessIds = this.report.witnessIds.filter(x => x !== id);
    this.report.involvedIds = this.report.involvedIds.filter(x => x !== id);
  }
  /** Name for someone named in the report, including people archived since. */
  personName(id: number): string {
    return this.person(id)?.employeeName ?? this.editing()?.people.find(p => p.employeeId === id)?.employeeName ?? 'Former employee';
  }

  submitReport(): void {
    if (this.busy()) return;
    const r = this.report, editing = this.editing();
    if (!r.title.trim() || !r.incidentType || !r.severity || !r.occurredOn || !r.description.trim()) {
      this.error.set('Enter a title, type, severity, date and time, and a description.'); return;
    }
    if (r.occurredOn > localNow()) { this.error.set('The incident date and time cannot be in the future.'); return; }
    const body: IncidentInput = {
      ...r, title: r.title.trim(), description: r.description.trim(), occurredOn: r.occurredOn.length === 16 ? r.occurredOn + ':00' : r.occurredOn,
      location: r.location?.trim() || null, immediateAction: r.immediateAction?.trim() || null,
      reportedBy: this.options()?.canChooseReporter ? r.reportedBy : null,
    };
    const { reportedBy: _, ...details } = body;
    const request = editing ? this.api.update(editing.incidentId, { ...details, version: editing.version }) : this.api.create(body);
    this.busy.set(true); this.error.set('');
    request.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
      next: response => {
        if (!response.success || !response.data) { this.error.set(response.message || 'Unable to save this incident.'); return; }
        this.replace(response.data);
        this.reporting.set(false); this.editing.set(null);
        if (!editing) { this.filter.set('all'); this.search.set(''); }
        this.success.set(editing ? response.message || `${response.data.incidentNumber} updated.` : `${response.data.incidentNumber} submitted. ${response.message}`);
      },
      error: e => this.error.set(e.error?.message || 'Unable to save this incident. Your entries are still here; please retry.'),
    });
  }

  // ---- Status: start review, close with an outcome, reopen with a reason ----
  openStatus(incident: IncidentRecord, target: IncidentStatus): void {
    if (this.busy() || !incident.canManage) return;
    this.closePanels(); this.statusNote = ''; this.statusError.set('');
    this.statusDraft.set({ incident, target });
    setTimeout(() => document.getElementById('status-note')?.focus());
  }
  noteRequired(draft: StatusDraft): boolean { return draft.target === 'Closed' || draft.incident.status === 'Closed'; }
  cancelStatus(): void { if (!this.busy()) this.statusDraft.set(null); }
  submitStatus(): void {
    const draft = this.statusDraft();
    if (!draft || this.busy()) return;
    const note = this.statusNote.trim();
    if (this.noteRequired(draft) && !note) {
      this.statusError.set(draft.target === 'Closed' ? 'Describe the outcome: what was found and what was done.' : 'Give a reason for reopening this incident.'); return;
    }
    this.busy.set(true); this.statusError.set('');
    this.api.changeStatus(draft.incident.incidentId, draft.target, note || null, draft.incident.version)
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
        next: response => {
          if (!response.success || !response.data) { this.statusError.set(response.message || 'Unable to change the status.'); return; }
          this.replace(response.data); this.statusDraft.set(null); this.success.set(response.message);
        },
        error: e => this.statusError.set(e.error?.message || 'Unable to change the status. Your note is still here; please retry.'),
      });
  }

  loadHistory(incident: IncidentRecord): void {
    if (this.history()[incident.incidentId]) return;
    this.api.get(incident.incidentId).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: response => { if (response.success && response.data?.history) this.history.update(h => ({ ...h, [incident.incidentId]: response.data!.history! })); },
      error: () => this.error.set('Unable to load the history of ' + incident.incidentNumber + '.'),
    });
  }

  // ---- Create review meeting ----
  private emptyMeeting(): MeetingForm {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    return { title: '', meetingModeId: null, date: localDate(tomorrow), startTime: '10:00', endTime: '11:00', timeZone: 'Asia/Kolkata', physicalLocation: '', hostEmployeeId: null };
  }
  canPlan(incident: IncidentRecord): boolean { return incident.canManage && incident.status !== 'Closed' && !this.hasMeeting(incident); }
  openMeeting(incident: IncidentRecord): void {
    const options = this.options();
    if (!options || this.busy() || !this.canPlan(incident)) return;
    const list: Candidate[] = [
      { employeeId: incident.reportedBy, employeeName: incident.reportedByName, employeeCode: incident.reportedByCode, tag: 'Reporter', selected: true },
      ...incident.people.map(p => ({ employeeId: p.employeeId, employeeName: p.employeeName, employeeCode: p.employeeCode, tag: p.involvement as Tag, selected: true })),
    ];
    // Archived employees cannot be added to new meetings; show them unselectable.
    const active = new Set(this.people().map(p => p.employeeId));
    this.candidates.set(list.map(c => ({ ...c, selected: active.has(c.employeeId) })));
    const online = options.meetingModes.find(m => m.name.toLowerCase() === 'online') ?? options.meetingModes[0];
    this.meeting = { ...this.emptyMeeting(), title: `Incident review: ${incident.title}`.slice(0, 300), meetingModeId: online?.id ?? null, hostEmployeeId: options.currentEmployeeId };
    this.addPerson = null; this.meetingError.set(''); this.closePanels();
    this.planning.set(incident);
    setTimeout(() => document.getElementById('incident-meeting-title')?.focus());
  }
  cancelMeeting(): void { if (!this.busy()) { this.planning.set(null); this.meetingError.set(''); } }
  isActive(id: number): boolean { return this.names().has(id); }
  toggle(candidate: Candidate, selected: boolean): void {
    this.candidates.update(list => list.map(c => c.employeeId === candidate.employeeId ? { ...c, selected } : c));
  }
  setAll(selected: boolean): void {
    this.candidates.update(list => list.map(c => ({ ...c, selected: selected && this.isActive(c.employeeId) })));
  }
  addParticipant(id: number | null): void {
    const p = id ? this.person(id) : undefined;
    if (p) this.candidates.update(list => [...list, { employeeId: p.employeeId, employeeName: p.employeeName, employeeCode: p.employeeCode, tag: 'Added', selected: true }]);
    setTimeout(() => (this.addPerson = null));
  }
  removeAdded(id: number): void { this.candidates.update(list => list.filter(c => !(c.tag === 'Added' && c.employeeId === id))); }
  modeName(): string { return this.options()?.meetingModes.find(m => m.id === this.meeting.meetingModeId)?.name.toLowerCase() ?? ''; }

  submitMeeting(): void {
    const incident = this.planning();
    if (!incident || this.busy()) return;
    const m = this.meeting;
    if (!m.title.trim() || !m.meetingModeId || !m.date || !m.startTime || !m.endTime || !m.hostEmployeeId) {
      this.meetingError.set('Enter a title, mode, date, start and end time, and choose a host.'); return;
    }
    if (m.endTime <= m.startTime) { this.meetingError.set('End time must be later than start time.'); return; }
    if (this.modeName() !== 'online' && !m.physicalLocation.trim()) { this.meetingError.set('Enter a location for a physical or hybrid meeting.'); return; }
    const time = (t: string) => (t.length === 5 ? t + ':00' : t);
    this.busy.set(true); this.meetingError.set('');
    this.api.createMeeting(incident.incidentId, {
      title: m.title.trim(), meetingModeId: m.meetingModeId, date: m.date, startTime: time(m.startTime), endTime: time(m.endTime),
      timeZone: m.timeZone.trim() || 'Asia/Kolkata', physicalLocation: m.physicalLocation.trim() || null, hostEmployeeId: m.hostEmployeeId,
      participantIds: this.candidates().filter(c => c.selected).map(c => c.employeeId),
    }).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
      next: response => {
        if (!response.success || !response.data) { this.meetingError.set(response.message || 'Unable to create the meeting.'); return; }
        const made = response.data;
        this.planning.set(null); this.created.set(made); this.success.set(response.message);
        // Reload the report: it is now Under review, with the meeting in its history.
        this.api.get(incident.incidentId).pipe(takeUntilDestroyed(this.destroy)).subscribe({ next: r => { if (r.success && r.data) this.replace(r.data); } });
        setTimeout(() => document.getElementById('incident-meeting-created')?.focus());
      },
      error: e => this.meetingError.set(e.error?.message || 'Unable to create the meeting. Your choices are still here; please retry.'),
    });
  }
}
