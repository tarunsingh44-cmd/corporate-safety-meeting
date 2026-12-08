import { localClock } from '../../core/local-clock';
import {Component,DestroyRef,OnInit,inject,signal} from '@angular/core';import {HttpClient} from '@angular/common/http';import {ActivatedRoute} from '@angular/router';import {takeUntilDestroyed} from '@angular/core/rxjs-interop';import {Subscription,finalize,map} from 'rxjs';
import {ApiResponse} from '../../core/models/api-response.model';import {environment} from '../../../environments/environment';
interface Delivery {id:number;kind:string;state:string;attempts:number;createdOn:string;processedOn:string|null;recipient:string|null;subject:string|null;result:string|null;}
interface EmailPage {mode:string;message:string;items:Delivery[];limit:number;}
@Component({selector:'app-meeting-email',standalone:false,templateUrl:'./email.html',styleUrl:'./email.css'})
export class MeetingEmailPage implements OnInit{
 private readonly http=inject(HttpClient);private readonly route=inject(ActivatedRoute);private readonly destroy=inject(DestroyRef);private request?:Subscription;private detail?:Subscription;
 id=0;readonly page=signal<EmailPage|null>(null);readonly busy=signal(false);readonly error=signal('');readonly preview=signal<{recipient:string|null;subject:string|null;textBody:string|null;state:string}|null>(null);
 ngOnInit():void{this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(p=>{this.request?.unsubscribe();this.detail?.unsubscribe();this.page.set(null);this.preview.set(null);this.error.set('');this.id=Number(p.get('id'));if(!Number.isSafeInteger(this.id)||this.id<=0){this.error.set('Invalid meeting.');return;}this.load();});}
 load():void{if(this.busy())return;this.page.set(null);this.preview.set(null);this.error.set('');this.busy.set(true);
  this.request=this.http.get<ApiResponse<EmailPage>>(this.url()).pipe(map(r=>{if(!r.success||!r.data)throw new Error(r.message);return r.data;}),takeUntilDestroyed(this.destroy),finalize(()=>this.busy.set(false))).subscribe({next:p=>this.page.set(p),error:e=>this.fail(e)});}
 open(d:Delivery):void{if(this.busy())return;this.preview.set(null);this.error.set('');this.busy.set(true);
  this.detail=this.http.get<ApiResponse<{recipient:string|null;subject:string|null;textBody:string|null;state:string}>>(this.url()+'/'+d.id).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.busy.set(false))).subscribe({next:r=>{if(r.success)this.preview.set(r.data);else this.error.set(r.message);},error:e=>this.fail(e)});}
 retry(d:Delivery):void{if(this.busy()||d.state!=='Failed')return;this.error.set('');this.busy.set(true);
  this.detail=this.http.post<ApiResponse<boolean>>(this.url()+'/'+d.id+'/retry',{}).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.busy.set(false))).subscribe({next:r=>{this.busy.set(false);if(r.success)this.load();else this.error.set(r.message);},error:e=>this.fail(e)});}
 private url():string{return environment.apiUrl+'/MeetingEmail/'+this.id;}
 private fail(e:{status?:number;error?:{message?:string}}):void{if([401,403,404].includes(e.status??0)){this.page.set(null);this.preview.set(null);}this.error.set(e.error?.message||'Unable to load email delivery. Please retry.');}
 clock(v:string|null):string{return localClock(v,'Not processed');}
}
