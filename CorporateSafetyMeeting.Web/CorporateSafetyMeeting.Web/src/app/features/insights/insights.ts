import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, map } from 'rxjs';
import { ApiResponse } from '../../core/models/api-response.model';
import { environment } from '../../../environments/environment';
import { FacilityChoice } from '../../core/services/facility-options.service';
export interface Insights {
  facilities?:FacilityChoice[];facilityId?:number|null;includeDescendants?:boolean;unassigned?:boolean;
  from:string;to:string;asOf:string;asOfDate:string;scope:string;department:string|null;meetingTypeId:number|null;
  departments:string[];meetingTypes:{id:number;name:string}[];totalMeetings:number;statuses:{status:string;count:number}[];
  attendance:{month:string;completedMeetings:number;assigned:number;recorded:number;notRecorded:number;coveragePercent:number|null}[];
  overdueCount:number;overdue:{id:number;meetingId:number;meetingCode:string;title:string;description:string;owner:string|null;dueDate:string;priority:string;status:string}[];
  pendingCount:number;pending:{meetingId:number;meetingCode:string;title:string;date:string;ready:boolean}[];queueLimit:number;
}
@Component({selector:'app-meeting-insights',standalone:false,templateUrl:'./insights.html',styleUrl:'./insights.css'})
export class MeetingInsights implements OnInit {
  private readonly http=inject(HttpClient);private readonly destroy=inject(DestroyRef);
  readonly data=signal<Insights|null>(null);readonly loading=signal(false);readonly error=signal('');
  from=this.day(-90);to=this.day(30);department='';type='';
  facility='';includeDescendants=true;facilities:FacilityChoice[]=[];
  departments:string[]=[];types:{id:number;name:string}[]=[];
  private day(offset:number):string {const d=new Date();d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
  ngOnInit():void{this.load();}
  reset():void{if(this.loading())return;this.from=this.day(-90);this.to=this.day(30);this.department='';this.type='';this.facility='';this.includeDescendants=true;this.load();}
  load():void{
    if(this.loading())return;this.data.set(null);this.error.set('');
    if(!this.from||!this.to||this.from>this.to||Date.parse(this.to)-Date.parse(this.from)>366*86400000){this.error.set('Choose a date range of up to 367 calendar days, with the start before the end.');return;}
    let params=new HttpParams().set('from',this.from).set('to',this.to);
    if(this.department)params=params.set('department',this.department);if(this.type)params=params.set('meetingTypeId',this.type);
    if(this.facility==='unassigned')params=params.set('unassigned',true);else if(this.facility)params=params.set('facilityId',this.facility).set('includeDescendants',this.includeDescendants);
    this.loading.set(true);
    this.http.get<ApiResponse<Insights>>(environment.apiUrl+'/MeetingInsights',{params}).pipe(map(r=>{if(!r.success||!r.data)throw new Error(r.message||'Unable to load insights.');return r.data;}),
      takeUntilDestroyed(this.destroy),finalize(()=>this.loading.set(false))).subscribe({
      next:r=>{this.data.set(r);this.departments=r.departments;this.types=r.meetingTypes;this.facilities=r.facilities??[];},
      error:e=>{if([401,403].includes(e.status)){this.departments=[];this.types=[];this.facilities=[];}this.error.set(e.error?.message||e.message||'Unable to load insights. Please retry.');}
    });
  }
}
