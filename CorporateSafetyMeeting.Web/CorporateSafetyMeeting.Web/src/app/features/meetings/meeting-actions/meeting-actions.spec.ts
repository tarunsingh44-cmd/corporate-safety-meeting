import { CommonModule } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { ActionItem, ActionsPage, ActionView } from '../../../core/services/meeting-actions.service';
import { AuthService } from '../../../core/services/auth.service';
import { MeetingActionsPage } from './meeting-actions';

describe('Action item workflow',()=>{
  let fixture:ComponentFixture<MeetingActionsPage>,page:MeetingActionsPage,http:HttpTestingController,params:BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const item:ActionItem={meetingActionItemId:7,meetingOccurrenceId:42,meetingAgendaId:null,actionDescription:'Arrange refresher training',assignedToEmployeeId:13,targetDate:'2026-11-01',priorityId:212,priorityName:'High',actionItemStatusId:201,statusName:'Open',statusActive:true,assignedToName:'Mira Patel',assignedToCode:'EMP13',agendaTitle:null,closedBy:null,closedByName:null,closedOn:null,createdBy:12,createdOn:'2026-11-06T09:00:00',modifiedBy:null,modifiedOn:null,isDeleted:'N',version:'101'};
  const view:ActionView={item,canEdit:true,ownerEligible:true,isOverdue:true,allowedActions:['start','complete','cancel']};
  const data:ActionsPage={meetingOccurrenceId:42,meetingCode:'SAFE42',meetingTitle:'Safety briefing',statusName:'Completed',canManage:true,canCreate:true,message:'Assign work to participants.',asOfDate:'2026-11-06',items:[view],owners:[{employeeId:13,employeeName:'Mira Patel',employeeCode:'EMP13'}],priorities:[{priorityId:212,priorityName:'High'}],agenda:[]};
  const load=(p=data,id=42)=>{http.expectOne('/api/MeetingActionItem/occurrence/'+id).flush({success:true,data:p});fixture.detectChanges();};
  beforeEach(()=>{
    params=new BehaviorSubject(convertToParamMap({id:'42'}));
    TestBed.configureTestingModule({declarations:[MeetingActionsPage],imports:[CommonModule,FormsModule,RouterModule.forRoot([])],providers:[provideHttpClient(),provideHttpClientTesting(),{provide:ActivatedRoute,useValue:{paramMap:params}},{provide:AuthService,useValue:{user:signal({employeeId:13})}}]});
    fixture=TestBed.createComponent(MeetingActionsPage);page=fixture.componentInstance;http=TestBed.inject(HttpTestingController);fixture.detectChanges();
  });
  afterEach(()=>{fixture.destroy();http.verify({ignoreCancelled:true});});
  it('shows server overdue flags without replacing workflow states and supports combined filters',()=>{
    load({...data,items:[view,{...view,isOverdue:false,item:{...item,meetingActionItemId:8,assignedToEmployeeId:14,statusName:'Completed',actionDescription:'Inspect exit signs'}}]});
    expect(page.outstanding()).toBe(1);expect(page.overdue()).toBe(1);expect(page.completed()).toBe(1);expect(page.items()[0].item.statusName).toBe('Open');
    page.filter.set('Assigned to me');expect(page.visible().length).toBe(1);page.search.set('exit');expect(page.visible().length).toBe(0);page.filter.set('Completed');expect(page.visible().length).toBe(1);
  });
  it('renders descriptions as text and keeps unrelated attendees read-only even through handlers',()=>{
    const restricted={...view,canEdit:false,allowedActions:[],item:{...item,actionDescription:'<img src=x onerror=alert(1)>'}} as ActionView;
    load({...data,canCreate:false,canManage:false,items:[restricted],owners:[],priorities:[]});
    expect(fixture.nativeElement.querySelector('img')).toBeNull();expect(fixture.nativeElement.textContent).toContain('<img src=x onerror=alert(1)>');
    page.open();page.open(restricted);page.ask(restricted,'complete');page.loadHistory(item);expect(page.editing()).toBe(false);expect(page.confirmation()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Edit action');expect(fixture.nativeElement.textContent).not.toContain('View history');
  });
  it('requires eligible owners and priority and saves only editable fields once',()=>{
    load();page.open();page.form.actionDescription='  Arrange briefing  ';page.form.targetDate='2026-11-20';page.form.priorityId=212;page.form.assignedToEmployeeId=999;page.save();http.expectNone('/api/MeetingActionItem');
    page.form.assignedToEmployeeId=13;page.save();page.save();const r=http.expectOne('/api/MeetingActionItem');expect(r.request.body).toEqual({meetingOccurrenceId:42,meetingAgendaId:null,actionDescription:'Arrange briefing',assignedToEmployeeId:13,targetDate:'2026-11-20',priorityId:212});
    r.flush({success:true,message:'Assigned.'});load();expect(page.editing()).toBe(false);expect(page.success()).toBe('Assigned.');
  });
  it('does not mutate the saved record while editing and preserves a conflicting draft',()=>{
    load();page.open(view);page.form.actionDescription='Unsaved change';expect(page.page()?.items[0].item.actionDescription).toBe(item.actionDescription);page.save();
    const r=http.expectOne('/api/MeetingActionItem/7');expect(r.request.method).toBe('PUT');expect(r.request.body.version).toBe('101');r.flush({message:'This action changed.'},{status:409,statusText:'Conflict'});
    expect(page.form.actionDescription).toBe('Unsaved change');expect(page.stale()).toBe(true);page.save();http.expectNone('/api/MeetingActionItem/7');page.close();page.ask(view,'cancel');expect(page.confirmation()).toBeNull();page.refresh();load();expect(page.stale()).toBe(false);
  });
  it('requires completion notes and respects per-item transition permissions',()=>{
    load();page.ask(view,'reopen');expect(page.confirmation()).toBeNull();page.ask(view,'complete');page.confirm();http.expectNone('/api/MeetingActionItem/7/transition');
    page.note='  Briefing delivered  ';page.confirm();page.confirm();const r=http.expectOne('/api/MeetingActionItem/7/transition');expect(r.request.body).toEqual({version:'101',action:'complete',note:'Briefing delivered'});r.flush({success:true});load();expect(page.confirmation()).toBeNull();
  });
  it('requires reasons for cancellation/reopening and permits an optional start note',()=>{
    load();page.ask(view,'cancel');page.confirm();http.expectNone('/api/MeetingActionItem/7/transition');page.note='x'.repeat(501);page.confirm();http.expectNone('/api/MeetingActionItem/7/transition');page.close();
    page.ask(view,'start');page.confirm();http.expectOne('/api/MeetingActionItem/7/transition').flush({success:true});load();
    const closed={...view,allowedActions:['reopen']} as ActionView;page.ask(closed,'reopen');page.confirm();http.expectNone('/api/MeetingActionItem/7/transition');page.note='Need another shift briefing';page.confirm();http.expectOne('/api/MeetingActionItem/7/transition').flush({success:true});load();
  });
  it('pages through read-only before/after history and deduplicates overlapping events',()=>{
    load();const event={auditId:50,actionType:'ActionCompleted',changedByName:'Mira Patel',changedOn:'2026-11-06T09:00:00',note:'Delivered',before:item,after:{...item,statusName:'Completed'}};
    page.loadHistory(item);http.expectOne('/api/MeetingActionItem/7/history').flush({success:true,data:{items:[event],nextBeforeId:50}});
    page.loadHistory(item,true);http.expectOne('/api/MeetingActionItem/7/history?beforeId=50').flush({success:true,data:{items:[event,{...event,auditId:49}],nextBeforeId:null}});
    fixture.detectChanges();expect(page.history().length).toBe(2);expect(fixture.nativeElement.querySelector('.action-history').textContent).toContain('Delivered');expect(fixture.nativeElement.querySelector('.snapshot-grid').textContent).toContain('Before');
  });
  it('clears retained history on failure and private editor contents when access changes',()=>{
    load();page.open(view);page.save();http.expectOne('/api/MeetingActionItem/7').flush({message:'Access changed'},{status:404,statusText:'Not found'});
    fixture.detectChanges();expect(page.page()).toBeNull();expect(page.form.actionDescription).toBe('');expect(fixture.nativeElement.textContent).not.toContain(item.actionDescription);
    page.refresh();load();page.loadHistory(item);http.expectOne('/api/MeetingActionItem/7/history').flush({message:'Access changed'},{status:403,statusText:'Forbidden'});expect(page.page()).toBeNull();expect(page.history()).toEqual([]);
  });
  it('cancels obsolete writes and history on route changes and clears previous meeting state',()=>{
    load();page.loadHistory(item);const h=http.expectOne('/api/MeetingActionItem/7/history');page.open(view);page.save();const w=http.expectOne('/api/MeetingActionItem/7');
    params.next(convertToParamMap({id:'43'}));expect(h.cancelled).toBe(true);expect(w.cancelled).toBe(true);expect(page.page()).toBeNull();expect(page.historyItem()).toBeNull();expect(page.form.actionDescription).toBe('');
    load({...data,meetingOccurrenceId:43,items:[]},43);expect(page.busy()).toBe(false);
  });
});
