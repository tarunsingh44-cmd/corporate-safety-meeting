import { localClock } from '../../core/local-clock';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize } from 'rxjs';
import { AutomaticReminder, InvitationDraft, InvitationPage, InvitationPerson, InvitationPreview, InvitationsService } from '../../core/services/invitations.service';
@Component({selector:'app-meeting-invitations',standalone:false,templateUrl:'./meeting-invitations.html',styleUrl:'./invitations.css'})
export class MeetingInvitationsPage {
  private readonly api=inject(InvitationsService);private readonly route=inject(ActivatedRoute);private readonly destroy=inject(DestroyRef);
  private id:number|null=null;private loadRequest?:Subscription;private writeRequest?:Subscription;private prepared:InvitationDraft|null=null;
  readonly page=signal<InvitationPage|null>(null);readonly loading=signal(false);readonly saving=signal(false);readonly busy=computed(()=>this.loading()||this.saving());
  readonly error=signal('');readonly success=signal('');readonly preview=signal<InvitationPreview|null>(null);readonly remindConfirm=signal(false);readonly selected=signal<number[]>([]);
  timeZone='';instructions='';reviewed=false;
  minutesBefore=60;automaticReviewed=false;
  readonly automaticCancel=signal<AutomaticReminder|null>(null);readonly reminderStale=signal(false);
  readonly currentReminder=computed(()=>this.page()?.automaticReminders?.find(r=>r.invitationId===this.page()?.invitationId)??null);
  readonly canSchedule=computed(()=>!!this.page()?.canRemind && !this.reminderStale() && (!this.currentReminder() || ['Scheduled','Cancelled'].includes(this.currentReminder()!.state)));
  ngOnInit():void{this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params=>{
    this.loadRequest?.unsubscribe();this.writeRequest?.unsubscribe();this.page.set(null);this.clearPreview();this.remindConfirm.set(false);this.selected.set([]);this.error.set('');this.success.set('');this.timeZone='';this.instructions='';
    const id=Number(params.get('id'));this.id=Number.isSafeInteger(id)&&id>0?id:null;if(!this.id){this.error.set('Invalid meeting. Open invitations from meeting details.');return;}this.load();
  });}
  private clearPreview():void{this.preview.set(null);this.prepared=null;this.reviewed=false;}
  private load():void{this.loading.set(true);this.page.set(null);this.error.set('');this.clearPreview();this.remindConfirm.set(false);this.automaticCancel.set(null);this.reminderStale.set(false);this.automaticReviewed=false;
    this.loadRequest=this.api.page(this.id!).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.loading.set(false))).subscribe({next:p=>{
      this.page.set({...p,automaticReminders:p.automaticReminders??[]});this.timeZone=p.timeZone??'';this.instructions=p.snapshot?.instructions||'';
      this.minutesBefore=this.currentReminder()?.minutesBefore??60;
      this.selected.set(p.people.filter(x=>x.eligible).slice(0,500).map(x=>x.participantId));
    },error:e=>this.fail(e)});}
  refresh():void{if(this.id&&!this.busy()&&!this.preview()&&!this.remindConfirm()){this.success.set('');this.load();}}
  toggle(person:InvitationPerson):void{if(this.busy()||this.preview()||!this.page()?.canPublish||!person.eligible)return;this.selected.update(ids=>ids.includes(person.participantId)?ids.filter(x=>x!==person.participantId):ids.length<500?[...ids,person.participantId]:ids);}
  prepare():void{
    if(this.busy()||this.preview()||!this.page()?.canPublish)return;
    if(this.instructions.trim().length>2000||!this.selected().length){this.error.set('Enter at most 2,000 instruction characters and select recipients.');return;}
    const draft={timeZone:this.timeZone.trim(),instructions:this.instructions.trim(),participantIds:[...this.selected()]};this.saving.set(true);this.error.set('');this.success.set('');
    this.writeRequest=this.api.preview(this.id!,draft).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.saving.set(false))).subscribe({next:p=>{this.prepared=draft;this.preview.set(p);this.reviewed=false;},error:e=>this.fail(e)});
  }
  back():void{if(!this.busy()){this.clearPreview();this.remindConfirm.set(false);}}
  publish():void{
    const p=this.preview();if(!p||!this.prepared||!this.reviewed||this.busy()||!this.page()?.canPublish)return;
    this.saving.set(true);this.error.set('');this.writeRequest=this.api.publish(this.id!,this.prepared,p.previewToken).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.saving.set(false))).subscribe({
      next:r=>{this.success.set(r.published+' invitation(s) published to app inboxes; '+r.alreadyPublished+' already had this revision. No email was sent.');this.load();},error:e=>{this.clearPreview();this.fail(e);}
    });
  }
  askReminder():void{if(!this.busy()&&!this.preview()&&this.page()?.canRemind){this.remindConfirm.set(true);this.error.set('');this.success.set('');}}
  remind():void{const p=this.page();if(!p?.canRemind||!p.invitationId||!this.remindConfirm()||this.busy())return;
    this.saving.set(true);this.writeRequest=this.api.remind(this.id!,p.invitationId).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.saving.set(false))).subscribe({
      next:r=>{this.success.set(r.published+' reminder(s) published; '+r.skipped+' already reminded today. Declined or unavailable recipients are excluded.');this.load();},error:e=>{this.remindConfirm.set(false);this.fail(e);}
    });
  }
  private fail(e:{status?:number;error?:{message?:string};message?:string}):void{
    if([401,403,404].includes(e.status??0)){this.page.set(null);this.clearPreview();this.remindConfirm.set(false);this.automaticCancel.set(null);this.selected.set([]);this.timeZone='';this.instructions='';}
    this.error.set(e.error?.message||e.message||'Unable to load or publish invitations. Refresh and retry.');
  }
  clock(v:string|null):string{return localClock(v);}
  reminderDue():string|null {
    const start=this.page()?.snapshot?.startUtc;
    if(!start||!Number.isInteger(this.minutesBefore)||this.minutesBefore<1||this.minutesBefore>10080)return null;
    const value=new Date(start).getTime()-this.minutesBefore*60000;
    return Number.isFinite(value)?new Date(value).toISOString():null;
  }
  scheduleAutomatic():void {
    const p=this.page();if(!p?.invitationId||!this.canSchedule()||this.busy()||this.preview()||this.remindConfirm()||!this.automaticReviewed||!this.reminderDue())return;
    this.saving.set(true);this.error.set('');this.success.set('');
    this.writeRequest=this.api.scheduleReminder(this.id!,p.invitationId,this.minutesBefore,this.currentReminder()?.version??null)
      .pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.saving.set(false))).subscribe({
        next:()=>{this.success.set('Automatic reminder scheduled. Keep the API running for delivery; recipients use Refresh inbox.');this.load();},
        error:e=>{this.automaticReviewed=false;this.reminderStale.set(true);this.fail(e);}
      });
  }
  askCancelAutomatic(reminder:AutomaticReminder):void {
    if(this.busy()||this.preview()||this.remindConfirm()||this.reminderStale()||reminder.state!=='Scheduled')return;
    this.automaticCancel.set(reminder);this.error.set('');this.success.set('');
  }
  cancelAutomatic():void {
    const reminder=this.automaticCancel();if(!reminder||this.busy()||this.reminderStale())return;
    this.saving.set(true);this.error.set('');
    this.writeRequest=this.api.cancelReminder(this.id!,reminder).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.saving.set(false))).subscribe({
      next:()=>{this.success.set('Automatic reminder cancelled. Existing inbox messages are retained.');this.load();},
      error:e=>{this.automaticCancel.set(null);this.reminderStale.set(true);this.fail(e);}
    });
  }
}
