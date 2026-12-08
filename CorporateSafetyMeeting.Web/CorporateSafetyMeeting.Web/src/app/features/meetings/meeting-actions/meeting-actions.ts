import { localClock } from '../../../core/local-clock';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Observable, Subscription, finalize, map } from 'rxjs';
import { ApiResponse } from '../../../core/models/api-response.model';
import { AuthService } from '../../../core/services/auth.service';
import { ActionHistoryEntry, ActionInput, ActionItem, ActionsPage, ActionTransition, ActionView, MeetingActionsService } from '../../../core/services/meeting-actions.service';

@Component({selector:'app-meeting-actions',standalone:false,templateUrl:'./meeting-actions.html',styleUrl:'./meeting-actions.css'})
export class MeetingActionsPage {
  private readonly service = inject(MeetingActionsService); private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef); private readonly auth = inject(AuthService);
  private id: number | null = null; private loadRequest?: Subscription; private writeRequest?: Subscription; private historyRequest?: Subscription;
  readonly page = signal<ActionsPage | null>(null); readonly loading = signal(false); readonly saving = signal(false); readonly busy = computed(()=>this.loading() || this.saving());
  readonly error = signal(''); readonly success = signal(''); readonly stale = signal(false); readonly editing = signal(false);
  readonly selected = signal<ActionView | null>(null); readonly confirmation = signal<{view:ActionView;action:ActionTransition} | null>(null);
  readonly search = signal(''); readonly filter = signal('All'); readonly filters = ['All','Assigned to me','Overdue','Open','In Progress','Completed','Cancelled'];
  readonly historyItem = signal<ActionItem | null>(null); readonly history = signal<ActionHistoryEntry[]>([]); readonly historyLoading = signal(false); readonly historyError = signal(''); readonly nextBeforeId = signal<number | null>(null);
  readonly items = computed(()=>this.page()?.items ?? []);
  readonly outstanding = computed(()=>this.items().filter(v=>['Open','In Progress'].includes(v.item.statusName)).length);
  readonly overdue = computed(()=>this.items().filter(v=>v.isOverdue).length);
  readonly completed = computed(()=>this.items().filter(v=>v.item.statusName==='Completed').length);
  readonly visible = computed(()=>this.items().filter(v=>{
    const f=this.filter(), q=this.search().trim().toLowerCase(), a=v.item;
    return (f==='All' || f==='Assigned to me' && a.assignedToEmployeeId===this.auth.user()?.employeeId || f==='Overdue' && v.isOverdue || f===a.statusName) &&
      (!q || [a.actionDescription,a.assignedToName,a.assignedToCode,a.agendaTitle,a.priorityName].some(s=>s?.toLowerCase().includes(q)));
  }));
  form: ActionInput = this.blank(); note = '';
  private blank(): ActionInput { return {meetingOccurrenceId:this.id ?? 0,meetingAgendaId:null,actionDescription:'',assignedToEmployeeId:null,targetDate:null,priorityId:0}; }
  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params=>{
      this.loadRequest?.unsubscribe();this.writeRequest?.unsubscribe();this.clearHistory();this.page.set(null);this.loading.set(false);this.saving.set(false);
      this.resetEditor();this.error.set('');this.success.set('');this.stale.set(false);this.search.set('');this.filter.set('All');
      const id=Number(params.get('id'));this.id=Number.isSafeInteger(id)&&id>0?id:null;this.form=this.blank();
      if(!this.id){this.error.set('Invalid meeting. Open action items from meeting details.');return;}this.load();
    });
  }
  private resetEditor(): void {this.editing.set(false);this.selected.set(null);this.confirmation.set(null);this.form=this.blank();this.note='';}
  private clearHistory(): void {this.historyRequest?.unsubscribe();this.historyItem.set(null);this.history.set([]);this.nextBeforeId.set(null);this.historyError.set('');this.historyLoading.set(false);}
  closeHistory(): void {this.clearHistory();}
  // Reloads keep the current content on screen (no blank page, no jump to the top); a failed reload clears it.
  private load(): void {
    this.loadRequest?.unsubscribe();this.clearHistory();this.loading.set(true);this.error.set('');this.stale.set(false);
    this.loadRequest=this.service.get(this.id!).pipe(map(r=>{if(!r.success||!r.data)throw new Error(r.message||'Unable to load action items.');return r.data;}),takeUntilDestroyed(this.destroy),finalize(()=>this.loading.set(false))).subscribe({
      next:p=>this.page.set(p),error:e=>{this.page.set(null);this.error.set([401,403,404].includes(e.status)?'This meeting is unavailable or your access has changed.':e.error?.message||e.message||'Unable to load action items. Refresh to retry.');}
    });
  }
  refresh(): void {if(this.id&&!this.busy()&&!this.editing()&&!this.confirmation()){this.success.set('');this.load();}}
  private available(): boolean {return !!this.page()&&!this.busy()&&!this.stale()&&!this.editing()&&!this.confirmation();}
  private input(a: ActionInput): ActionInput {return {meetingOccurrenceId:this.id!,meetingAgendaId:a.meetingAgendaId,actionDescription:a.actionDescription.trim(),assignedToEmployeeId:a.assignedToEmployeeId,targetDate:a.targetDate||null,priorityId:a.priorityId};}
  open(view: ActionView | null = null): void {
    if(!this.available() || !(view ? view.canEdit : this.page()?.canCreate))return;
    this.selected.set(view);this.form=view?this.input(view.item):this.blank();this.editing.set(true);this.error.set('');this.success.set('');
  }
  close(): void {if(!this.busy())this.resetEditor();}
  save(): void {
    const p=this.page(), selected=this.selected();
    if(!p||!this.editing()||this.busy()||this.stale()||!(selected?selected.canEdit:p.canCreate))return;
    const body=this.input(this.form);
    if(!body.actionDescription||body.actionDescription.length>5000||!body.targetDate||!/^\d{4}-\d{2}-\d{2}$/.test(body.targetDate)||
      !p.owners.some(o=>o.employeeId===body.assignedToEmployeeId)||!p.priorities.some(o=>o.priorityId===body.priorityId)||
      body.meetingAgendaId!==null&&!p.agenda.some(o=>o.meetingAgendaId===body.meetingAgendaId)){this.error.set('Enter a description, active participant owner, due date and active priority. Choose a topic from this meeting, or leave it unlinked.');return;}
    this.change(selected?this.service.update(selected.item,body):this.service.create(body));
  }
  ask(view: ActionView, action: ActionTransition): void {
    if(!this.available()||!view.allowedActions.includes(action))return;
    this.confirmation.set({view,action});this.note='';this.error.set('');this.success.set('');
  }
  confirm(): void {
    const c=this.confirmation();if(!c||!c.view.allowedActions.includes(c.action)||this.busy()||this.stale())return;
    const note=this.note.trim();if(note.length>500||c.action!=='start'&&!note){this.error.set('Enter a completion note or reason, up to 500 characters.');return;}
    this.change(this.service.transition(c.view.item,c.action,note));
  }
  private change(request: Observable<ApiResponse<ActionView>>): void {
    this.saving.set(true);this.error.set('');this.success.set('');
    this.writeRequest=request.pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.saving.set(false))).subscribe({
      next:r=>{if(!r.success){this.error.set(r.message||'Unable to save this change.');return;}this.resetEditor();this.success.set(r.message||'Action item saved.');this.load();},
      error:e=>{if([401,403,404].includes(e.status)){this.page.set(null);this.clearHistory();this.resetEditor();}
        if(e.status===409)this.stale.set(true);this.error.set(e.error?.message||'Unable to save. Refresh the meeting or retry if you still have access.');}
    });
  }
  loadHistory(item: ActionItem, older=false): void {
    if(!this.page()?.canManage||this.busy()||this.historyLoading()||older&&!this.nextBeforeId())return;
    if(!older){this.clearHistory();this.historyItem.set(item);}this.historyLoading.set(true);this.historyError.set('');
    this.historyRequest=this.service.history(item.meetingActionItemId,older?this.nextBeforeId():null).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.historyLoading.set(false))).subscribe({
      next:r=>{if(!r.success||!r.data){this.history.set([]);this.nextBeforeId.set(null);this.historyError.set(r.message||'Unable to load history.');return;}
        this.history.update(rows=>older?[...rows,...r.data!.items.filter(x=>!rows.some(y=>y.auditId===x.auditId))]:r.data!.items);this.nextBeforeId.set(r.data.nextBeforeId);},
      error:e=>{this.history.set([]);this.nextBeforeId.set(null);if([401,403,404].includes(e.status)){this.page.set(null);this.clearHistory();this.writeRequest?.unsubscribe();this.resetEditor();this.error.set('Action access has changed. Refresh the meeting.');}this.historyError.set(e.error?.message||'Unable to load history. Please retry.');}
    });
  }
  label(action: ActionTransition): string {return {start:'Start work',complete:'Complete action',cancel:'Cancel action',reopen:'Reopen action'}[action];}
  eventLabel(action: string): string {return ({ActionCreated:'Assigned',ActionUpdated:'Details updated',ActionStarted:'Work started',ActionCompleted:'Completed',ActionCancelled:'Cancelled',ActionReopened:'Reopened'} as Record<string,string>)[action]??action;}
  clock(value: string | null): string { return localClock(value); }
}
