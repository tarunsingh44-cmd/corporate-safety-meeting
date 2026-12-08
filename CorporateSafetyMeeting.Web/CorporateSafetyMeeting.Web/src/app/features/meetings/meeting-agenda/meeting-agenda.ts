import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Observable, Subscription, finalize, map } from 'rxjs';
import { AgendaInput, AgendaItem, AgendaPage, AgendaProgressEvent, MeetingAgendaService } from '../../../core/services/meeting-agenda.service';
import { ApiResponse } from '../../../core/models/api-response.model';

@Component({ selector: 'app-meeting-agenda', standalone: false, templateUrl: './meeting-agenda.html', styleUrl: './meeting-agenda.css' })
export class MeetingAgendaPage implements OnInit {
  private readonly service = inject(MeetingAgendaService); private readonly route = inject(ActivatedRoute); private readonly destroy = inject(DestroyRef);
  private id: number | null = null; private context = 0; private loadRequest?: Subscription; private writeRequest?: Subscription;
  readonly page = signal<AgendaPage | null>(null); readonly loading = signal(false); readonly saving = signal(false);
  readonly busy = computed(() => this.loading() || this.saving()); readonly error = signal(''); readonly success = signal(''); readonly stale = signal(false);
  readonly editing = signal(false); readonly selected = signal<AgendaItem | null>(null); readonly confirmation = signal<{ item: AgendaItem; restore: boolean } | null>(null);
  readonly view = signal<'active' | 'removed'>('active'); readonly search = signal('');
  readonly progressConfirmation=signal<{item:AgendaItem;action:string}|null>(null);progressNote='';
  readonly historyItem=signal<AgendaItem|null>(null);readonly historyEvents=signal<AgendaProgressEvent[]>([]);
  readonly historyNext=signal<number|null>(null);readonly historyLoading=signal(false);readonly historyError=signal('');private historyRequest?:Subscription;
  readonly completed=computed(()=>this.active().filter(x=>x.statusName==='Completed').length);
  readonly discussing=computed(()=>this.active().filter(x=>x.statusName==='In Progress').map(x=>x.agendaTitle).join(', '));
  readonly active = computed(() => this.page()?.items.filter(x => x.isDeleted === 'N') ?? []);
  readonly removed = computed(() => this.page()?.items.filter(x => x.isDeleted === 'Y') ?? []);
  readonly minutes = computed(() => this.active().reduce((sum, x) => sum + (x.estimatedMinutes ?? 0), 0));
  readonly unestimated = computed(() => this.active().filter(x => x.estimatedMinutes === null).length);
  readonly canEdit = computed(() => !!this.page()?.canEdit && !this.stale());
  readonly canReorder = computed(() => this.active().every(x => x.statusActive && x.statusName === 'Pending') && !this.search().trim());
  readonly visible = computed(() => (this.view() === 'active' ? this.active() : this.removed()).filter(x =>
    [x.agendaTitle, x.agendaDescription, x.presenterName, x.presenterCode].join(' ').toLowerCase().includes(this.search().trim().toLowerCase())));
  form: AgendaInput = this.blank(); reason = '';
  private blank(): AgendaInput { return { meetingOccurrenceId: this.id ?? 0, sequenceNo: 1, agendaTitle: '', agendaDescription: '', presenterEmployeeId: null, estimatedMinutes: null, remarks: '' }; }
  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params => {
      this.context++; this.loadRequest?.unsubscribe(); this.writeRequest?.unsubscribe(); this.loading.set(false); this.saving.set(false);
      this.page.set(null); this.editing.set(false); this.selected.set(null); this.confirmation.set(null); this.stale.set(false); this.error.set(''); this.success.set(''); this.search.set(''); this.view.set('active');
      this.progressConfirmation.set(null);this.progressNote='';this.closeHistory();
      const id = Number(params.get('id')); this.id = Number.isSafeInteger(id) && id > 0 ? id : null; this.form = this.blank();
      if (this.id === null) { this.error.set('Invalid meeting. Open the agenda from meeting details.'); return; } this.load();
    });
  }
  refresh(): void { if (!this.busy() && !this.editing() && !this.confirmation() && !this.progressConfirmation() && this.id) this.load(); }
  // Reloads keep the current content on screen (no blank page, no jump to the top); a failed reload clears it.
  private load(): void {
    this.loadRequest?.unsubscribe(); this.loading.set(true); this.error.set(''); this.stale.set(false);
    this.closeHistory();
    this.loadRequest = this.service.get(this.id!).pipe(map(r => {
      if (!r.success || !r.data || !Array.isArray(r.data.items)) throw new Error(r.message || 'Unable to load the agenda.'); return r.data;
    }), takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false))).subscribe({ next: data => this.page.set(data), error: e => { this.page.set(null); this.error.set(
      e.status === 403 || e.status === 404 ? 'This meeting is unavailable or your access has changed.' : e.error?.message || e.message || 'Unable to load the agenda. Use Refresh to retry.'); } });
  }
  editable(item: AgendaItem): boolean { return this.canEdit() && item.statusActive && item.statusName === 'Pending'; }
  private available(): boolean { return this.canEdit() && !this.busy() && !this.editing() && !this.confirmation() && !this.progressConfirmation(); }
  open(item?: AgendaItem): void {
    if (!this.available() || (item && (!this.editable(item) || item.isDeleted !== 'N'))) return;
    const used = new Set(this.active().map(x => x.sequenceNo)); let next = Math.max(0, ...used) + 1;
    if (next > 1000000) { next = 1; while (used.has(next)) next++; }
    this.form = item ? this.input(item) : { ...this.blank(), sequenceNo: next }; this.selected.set(item ?? null); this.editing.set(true); this.error.set(''); this.success.set('');
  }
  cancel(): void { if (this.busy()) return; this.editing.set(false); this.selected.set(null); this.confirmation.set(null); this.progressConfirmation.set(null);this.progressNote=''; this.form = this.blank(); this.reason = ''; }
  private input(x: AgendaInput): AgendaInput {
    return { meetingOccurrenceId: this.id!, sequenceNo: x.sequenceNo, agendaTitle: x.agendaTitle.trim(), agendaDescription: x.agendaDescription?.trim() || null,
      presenterEmployeeId: x.presenterEmployeeId, estimatedMinutes: x.estimatedMinutes, remarks: x.remarks?.trim() || null };
  }
  save(): void {
    if (!this.editing() || !this.canEdit() || this.busy()) return;
    const body = this.input(this.form);
    if (!body.agendaTitle || body.agendaTitle.length > 300 || !Number.isInteger(body.sequenceNo) || body.sequenceNo < 1 || body.sequenceNo > 1000000 ||
      body.estimatedMinutes !== null && (!Number.isInteger(body.estimatedMinutes) || body.estimatedMinutes < 1 || body.estimatedMinutes > 1440)) {
      this.error.set('Enter a title, a whole-number position, and an optional estimate of 1–1440 minutes.'); return;
    }
    const item = this.selected(); this.change(item ? this.service.update(item, body) : this.service.create(body));
  }
  ask(item: AgendaItem, restore: boolean): void {
    if (!this.available() || !this.editable(item) || (item.isDeleted === 'Y') !== restore) return;
    this.confirmation.set({ item, restore }); this.reason = ''; this.error.set(''); this.success.set('');
  }
  confirm(): void {
    const action = this.confirmation(); if (!action || !this.canEdit() || this.busy()) return;
    if (!action.restore && (!this.reason.trim() || this.reason.trim().length > 500)) { this.error.set('Enter a removal reason of 1–500 characters.'); return; }
    this.change(action.restore ? this.service.restore(action.item) : this.service.remove(action.item, this.reason.trim()), action.restore);
  }
  move(item: AgendaItem, offset: number): void {
    if (!this.available() || !this.canReorder() || this.view() !== 'active') return;
    const rows = [...this.active()]; const index = rows.findIndex(x => x.meetingAgendaId === item.meetingAgendaId); const target = index + offset;
    if (index < 0 || target < 0 || target >= rows.length) return;
    [rows[index], rows[target]] = [rows[target], rows[index]]; this.change(this.service.reorder(this.id!, rows));
  }
  private change<T>(request: Observable<ApiResponse<T>>, showActive = false): void {
    const context = this.context; this.saving.set(true); this.error.set(''); this.success.set('');
    this.writeRequest = request.pipe(takeUntilDestroyed(this.destroy), finalize(() => { if (context === this.context) this.saving.set(false); })).subscribe({
      next: r => {
        if (context !== this.context) return;
        if (!r.success) { this.error.set(r.message || 'Unable to save the agenda.'); return; }
        this.editing.set(false); this.selected.set(null); this.confirmation.set(null); this.form = this.blank(); this.reason = '';
        this.progressConfirmation.set(null);this.progressNote='';
        this.success.set(r.message || 'Agenda saved.'); if (showActive) this.view.set('active'); this.load();
      }, error: e => {
        if (context !== this.context) return;
        if ([401,403,404].includes(e.status)) { this.page.set(null); this.editing.set(false); this.confirmation.set(null); this.form = this.blank();this.progressConfirmation.set(null);this.progressNote='';this.closeHistory(); }
        if (e.status === 409) this.stale.set(true);
        this.error.set(e.error?.message || 'Unable to save the agenda. Your entries are still here; please retry.');
      }
    });
  }
  actions(item:AgendaItem):string[]{return this.page()?.canProgress&&!this.stale()&&item.isDeleted==='N' ? this.page()?.progressActions?.[item.meetingAgendaId]??[] : [];}
  actionLabel(action:string):string{return ({start:'Start topic',complete:'Complete topic',skip:'Skip topic',defer:'Defer topic',reopen:'Reopen topic'} as Record<string,string>)[action]??action;}
  needsReason(action:string):boolean{return ['skip','defer','reopen'].includes(action);}
  askProgress(item:AgendaItem,action:string):void {
    if(this.busy()||this.editing()||this.confirmation()||this.progressConfirmation()||!this.actions(item).includes(action))return;
    this.progressConfirmation.set({item,action});this.progressNote='';this.error.set('');this.success.set('');
  }
  confirmProgress():void {
    const pending=this.progressConfirmation();if(!pending||this.busy()||!this.actions(pending.item).includes(pending.action))return;
    const note=this.progressNote.trim();if(note.length>500||this.needsReason(pending.action)&&!note){this.error.set('Enter a reason of 1–500 characters for skipping, deferring or reopening.');return;}
    this.change(this.service.progress(pending.item,pending.action,note||null));
  }
  openHistory(item:AgendaItem):void {
    if(this.busy()||!this.page())return;this.closeHistory();this.historyItem.set(item);this.loadHistory();
  }
  closeHistory():void {this.historyRequest?.unsubscribe();this.historyItem.set(null);this.historyEvents.set([]);this.historyNext.set(null);this.historyLoading.set(false);this.historyError.set('');}
  moreHistory():void {if(this.historyNext()&&!this.historyLoading())this.loadHistory(this.historyNext());}
  private loadHistory(beforeId?:number|null):void {
    const item=this.historyItem();if(!item)return;this.historyLoading.set(true);this.historyError.set('');
    this.historyRequest=this.service.history(item,beforeId).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.historyLoading.set(false))).subscribe({
      next:r=>{if(!r.success||!r.data){this.historyError.set(r.message||'Unable to load discussion history.');return;}const known=new Set(this.historyEvents().map(e=>e.auditId));this.historyEvents.update(rows=>[...rows,...r.data!.items.filter(e=>!known.has(e.auditId))]);this.historyNext.set(r.data.nextBeforeId);},
      error:e=>{if([401,403,404].includes(e.status)){this.closeHistory();this.page.set(null);this.cancel();this.error.set('This topic is unavailable or your access changed.');}else this.historyError.set(e.error?.message||'Unable to load history. Close and reopen it to retry.');}
    });
  }
}
