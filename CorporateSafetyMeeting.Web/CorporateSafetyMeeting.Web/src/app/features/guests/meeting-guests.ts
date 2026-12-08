import { localClock } from '../../core/local-clock';
import {Component,DestroyRef,OnInit,inject,signal} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {ActivatedRoute} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Subscription,finalize} from 'rxjs';
import {ApiResponse} from '../../core/models/api-response.model';
import {environment} from '../../../environments/environment';

interface Guest {id:number;name:string;email:string;version:number;expiresAt:string;tokenUsedOn:string|null;revokedOn:string|null;
 visits:{joinedOn:string;leftOn:string|null;lastSeenOn:string;closeReason:string|null;seconds:number}[];}
interface GuestPage {meetingCode:string;meetingTitle:string;canInvite:boolean;guests:Guest[];}
@Component({selector:'app-meeting-guests',standalone:false,templateUrl:'./meeting-guests.html',styleUrl:'./meeting-guests.css'})
export class MeetingGuests implements OnInit {
 private readonly http=inject(HttpClient);private readonly route=inject(ActivatedRoute);private readonly destroy=inject(DestroyRef);private request?:Subscription;
 id=0;name='';email='';hours=72;
 readonly page=signal<GuestPage|null>(null);readonly busy=signal(false);readonly error=signal('');readonly link=signal('');readonly message=signal('');
 readonly confirmation=signal<{guest:Guest;action:'link'|'revoke'}|null>(null);
 ngOnInit():void {this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(p=>{
  this.request?.unsubscribe();this.busy.set(false);this.page.set(null);this.link.set('');this.confirmation.set(null);this.error.set('');this.message.set('');
  this.id=Number(p.get('id'));if(!Number.isSafeInteger(this.id)||this.id<=0){this.error.set('Invalid meeting.');return;}this.load();
 });}
 load():void {if(this.busy())return;this.error.set('');this.busy.set(true);
  this.request=this.http.get<ApiResponse<GuestPage>>(this.url()).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.busy.set(false)))
  .subscribe({next:r=>{if(r.success)this.page.set(r.data);else this.error.set(r.message);},error:e=>this.fail(e)});
 }
 create():void {if(this.busy()||!this.page()?.canInvite)return;this.save('',{name:this.name.trim(),email:this.email.trim(),accessHours:Number(this.hours)});}
 confirm():void {const c=this.confirmation();if(c&&!this.busy())this.save('/'+c.guest.id+'/'+c.action,{version:c.guest.version,accessHours:Number(this.hours)});}
 private save(path:string,body:object):void {
  this.busy.set(true);this.error.set('');this.link.set('');this.message.set('');
  this.request=this.http.post<ApiResponse<{link?:string}|boolean>>(this.url()+path,body).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.busy.set(false))).subscribe({
   next:r=>{this.busy.set(false);if(!r.success){this.error.set(r.message);return;}
    if(typeof r.data==='object'&&r.data?.link){this.link.set(r.data.link);this.message.set('Invitation ready. Copy the private link below or check Email delivery.');}
    else this.message.set('Guest access revoked.');
    if(!path){this.name='';this.email='';}this.confirmation.set(null);this.load();},error:e=>this.fail(e)});
 }
 async copy():Promise<void>{try{await navigator.clipboard.writeText(this.link());this.message.set('Private invitation link copied.');}catch{this.message.set('Select the link below and copy it manually.');}}
 status(g:Guest):string{return g.revokedOn?'Revoked':Date.parse(g.expiresAt)<=Date.now()?'Expired':g.tokenUsedOn?'Opened':'Ready to open';}
 minutes(g:Guest):number{return Math.floor(g.visits.reduce((sum,v)=>sum+v.seconds,0)/60);}
 clock(v:string):string{return localClock(v);}
 private url():string{return environment.apiUrl+'/MeetingGuests/'+this.id;}
 private fail(e:{status?:number;error?:{message?:string}}):void {
  if([401,403,404].includes(e.status??0)){this.page.set(null);this.link.set('');this.confirmation.set(null);}
  this.error.set(e.error?.message||'Guest access could not be updated. Refresh and try again.');
 }
}
