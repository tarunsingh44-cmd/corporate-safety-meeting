import { localClock } from '../../core/local-clock';
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize } from 'rxjs';
import { InboxMessage, InvitationsService } from '../../core/services/invitations.service';
import { WorkCounts } from '../../core/services/my-work.service';
@Component({selector:'app-inbox',standalone:false,templateUrl:'./inbox.html',styleUrl:'./invitations.css'})
export class Inbox {
  private readonly api=inject(InvitationsService);private readonly destroy=inject(DestroyRef);
  private listRequest?:Subscription;private detailRequest?:Subscription;private responseRequest?:Subscription;
  readonly messages=signal<InboxMessage[]>([]);readonly selected=signal<InboxMessage|null>(null);readonly nextBeforeId=signal<number|null>(null);
  readonly loading=signal(false);readonly opening=signal(false);readonly saving=signal(false);readonly busy=computed(()=>this.loading()||this.opening()||this.saving());
  readonly error=signal('');readonly success=signal('');readonly unread=computed(()=>this.messages().filter(m=>!m.readOn).length);
  // New messages appear without pressing Refresh: the navigation badge count is checked every minute, and when
  // it goes up the first page is fetched again and new messages are added on top (the open message stays open).
  private readonly counts=inject(WorkCounts);private lastUnread:number|null=null;
  private readonly watchNew=effect(()=>{const unread=this.counts.values()?.unreadInbox;if(unread==null)return;
    const previous=this.lastUnread;this.lastUnread=unread;if(previous!==null&&unread>previous)untracked(()=>this.checkNew());});
  checkNew():void{if(this.busy())return;
    this.api.inbox(null).pipe(takeUntilDestroyed(this.destroy)).subscribe({next:p=>{const known=new Set(this.messages().map(m=>m.id));const fresh=p.items.filter(m=>!known.has(m.id));
      if(fresh.length){this.messages.update(rows=>[...fresh,...rows]);this.success.set(fresh.length===1?'1 new message.':fresh.length+' new messages.');}},error:()=>{}});}
  ngOnInit():void{this.load();}
  refresh():void{if(!this.busy()){this.success.set('');this.load();}}
  more():void{if(!this.busy()&&this.nextBeforeId())this.load(true);}
  private load(older=false):void {
    this.listRequest?.unsubscribe();if(!older){this.detailRequest?.unsubscribe();this.selected.set(null);this.messages.set([]);this.nextBeforeId.set(null);}
    this.loading.set(true);this.error.set('');
    this.listRequest=this.api.inbox(older?this.nextBeforeId():null).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.loading.set(false))).subscribe({
      next:p=>{this.messages.update(rows=>older?[...rows,...p.items.filter(x=>!rows.some(y=>y.id===x.id))]:p.items);this.nextBeforeId.set(p.nextBeforeId);},error:e=>this.fail(e)
    });
  }
  open(m:InboxMessage):void{if(this.busy())return;this.detailRequest?.unsubscribe();this.selected.set(null);this.error.set('');this.success.set('');this.opening.set(true);
    this.detailRequest=this.api.open(m.id).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.opening.set(false))).subscribe({
      next:current=>{this.selected.set(current);this.messages.update(rows=>rows.map(x=>x.id===current.id?current:x));this.counts.refresh(true);},error:e=>this.fail(e)
    });
  }
  close():void{if(!this.busy()){this.selected.set(null);this.success.set('');}}
  respond(response:string):void{const m=this.selected();if(!m?.canRespond||this.busy()||!['Accepted','Declined','Tentative'].includes(response))return;
    this.saving.set(true);this.error.set('');this.success.set('');
    this.responseRequest=this.api.respond(m,response).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.saving.set(false))).subscribe({
      next:current=>{this.selected.set(current);this.messages.update(rows=>rows.map(x=>x.invitationId===current.invitationId?{...x,response:current.response,respondedOn:current.respondedOn,version:current.version}:x));this.success.set('Your response is now '+current.response.toLowerCase()+'.');},
      error:e=>{if(e.status===409)this.selected.set(null);this.fail(e);}
    });
  }
  private fail(e:{status?:number;error?:{message?:string};message?:string}):void{
    if([401,403,404].includes(e.status??0)){this.selected.set(null);this.messages.set([]);this.nextBeforeId.set(null);this.listRequest?.unsubscribe();this.detailRequest?.unsubscribe();this.responseRequest?.unsubscribe();}
    this.error.set(e.error?.message||e.message||'Unable to load or update your inbox. Refresh to retry.');
  }
  kind(value:string):string{return ({Invitation:'Meeting invitation',Reminder:'Meeting reminder',Changed:'Meeting details changed',Cancelled:'Meeting cancelled'} as Record<string,string>)[value]??value;}
  clock(value:string|null):string{return localClock(value);}
}
